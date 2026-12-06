import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  CreateOtaTaskInput,
  DeviceItem,
  FirmwareItem,
  OtaDeviceStatus,
  OtaProgressPayload,
  OtaTaskDetail,
  OtaTaskDeviceItem,
  OtaTaskStatus,
  OtaTaskSummary,
  Paginated,
} from '@iotbase/types';
import { thingTopics } from '@iotbase/mqtt';
import { buildPaginated, formatDateTime, normalizePage, nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import { env } from '../config/env.js';
import { events, PlatformEvents } from '../events/bus.js';
import { publishDownlink } from '../mqtt/ingest.js';
import {
  sqlCountFirmwares,
  sqlCountOtaTasks,
  sqlCountTasksByFirmware,
  sqlDeleteFirmware,
  sqlExpireStaleOtaDevices,
  sqlInsertFirmware,
  sqlInsertOtaTask,
  sqlInsertOtaTaskDevices,
  sqlResetFailedOtaDevices,
  sqlSelectFirmwareById,
  sqlSelectFirmwares,
  sqlSelectFirmwaresByProduct,
  sqlSelectOtaStatusCounts,
  sqlSelectOtaTaskById,
  sqlSelectOtaTaskDeviceById,
  sqlSelectOtaTaskDeviceForDevice,
  sqlSelectOtaTaskDevices,
  sqlSelectOtaTasks,
  sqlSelectPendingOtaDevicesByDevice,
  sqlSelectStaleOtaTaskIds,
  sqlSelectSucceededOtaDevices,
  sqlSkipNonTerminalOtaDevices,
  sqlUpdateOtaTask,
  sqlUpdateOtaTaskDevice,
  type FirmwareRow,
  type OtaPendingDeviceRow,
  type OtaTaskDeviceRow,
  type OtaTaskRow,
} from '../sql/ota.sql.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import { deviceService } from './device.service.js';
import { productService } from './product.service.js';

const log = moduleLogger('ota');
const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;
const TERMINAL_DEVICE_STATUSES = new Set<OtaDeviceStatus>([
  'success',
  'failed',
  'timeout',
  'skipped',
]);

export interface CreateFirmwareInput {
  productId: number;
  version: string;
  title: string;
  description: string | null;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
}

export interface OtaProgressEvent {
  device: DeviceItem;
  payload: OtaProgressPayload;
}

function toFirmware(row: FirmwareRow): FirmwareItem {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product_name,
    productKey: row.product_key,
    version: row.version,
    title: row.title,
    description: row.description,
    fileName: row.file_name,
    sizeBytes: Number(row.size_bytes),
    checksum: row.checksum,
    status: row.status,
    downloadUrl: buildDownloadUrl(row.id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toTask(row: OtaTaskRow): OtaTaskSummary {
  return {
    id: row.id,
    name: row.name,
    firmwareId: row.firmware_id,
    firmwareVersion: row.firmware_version,
    firmwareTitle: row.firmware_title,
    productId: row.product_id,
    productName: row.product_name,
    productKey: row.product_key,
    targetType: row.target_type,
    targetDesc: row.target_desc,
    status: row.status,
    totalDevices: Number(row.total_devices),
    successCount: Number(row.success_count),
    failedCount: Number(row.failed_count),
    pendingCount: Number(row.pending_count),
    rollbackTaskId: row.rollback_task_id,
    createdAt: row.created_at,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}

function toTaskDevice(row: OtaTaskDeviceRow): OtaTaskDeviceItem {
  return {
    id: row.id,
    taskId: row.task_id,
    devicePk: row.device_pk,
    deviceId: row.device_id,
    deviceName: row.device_name,
    status: row.status,
    progress: Number(row.progress),
    attempts: Number(row.attempts),
    previousVersion: row.previous_version,
    error: row.error,
    dispatchedAt: row.dispatched_at,
    finishedAt: row.finished_at,
    updatedAt: row.updated_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

export function buildDownloadUrl(firmwareId: number): string {
  const expires = Math.floor(Date.now() / 1000) + env.ota.downloadTtlSeconds;
  const signature = createHmac('sha256', env.ota.downloadSecret)
    .update(`${firmwareId}:${expires}`)
    .digest('hex');
  return `${env.ota.downloadBaseUrl}/api/ota/firmwares/${firmwareId}/download?expires=${expires}&signature=${signature}`;
}

export function verifyDownloadSignature(
  firmwareId: number,
  expires: number,
  signature: string,
): boolean {
  if (!Number.isFinite(expires) || expires < Math.floor(Date.now() / 1000)) return false;
  const expected = createHmac('sha256', env.ota.downloadSecret)
    .update(`${firmwareId}:${expires}`)
    .digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(signature, 'hex');
  } catch {
    return false;
  }
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

class OtaService {
  private started = false;

  async listFirmwares(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    productId?: number;
    status?: string;
  }): Promise<Paginated<FirmwareItem>> {
    const { page, pageSize, offset } = normalizePage(query);
    const filters = {
      productId: query.productId,
      keyword: query.keyword,
      status: query.status,
    };
    const listFragment = sqlSelectFirmwares(filters, pageSize, offset);
    const countFragment = sqlCountFirmwares(filters);
    const [rows, countRow] = await Promise.all([
      db.rows<FirmwareRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toFirmware), countRow?.total ?? 0, page, pageSize);
  }

  async getFirmware(firmwareId: number): Promise<FirmwareItem> {
    const row = await db.first<FirmwareRow>(...toArgs(sqlSelectFirmwareById(firmwareId)));
    if (!row) throw notFound('固件不存在');
    return toFirmware(row);
  }

  async createFirmware(input: CreateFirmwareInput, operatorId: number): Promise<FirmwareItem> {
    const version = input.version.trim();
    if (!VERSION_RE.test(version)) {
      throw badRequest('固件版本号只能包含字母、数字、点、下划线、加号与短横线（最长 64 位）');
    }
    if (!input.buffer || input.buffer.length === 0) throw badRequest('固件文件不能为空');
    if (input.buffer.length > env.ota.maxFileBytes) {
      throw badRequest(`固件文件不能超过 ${Math.round(env.ota.maxFileBytes / 1024 / 1024)}MB`);
    }
    await productService.get(input.productId);

    const checksum = createHash('sha256').update(input.buffer).digest('hex');
    const storagePath = `${randomUUID()}.bin`;
    await mkdir(env.ota.storageDir, { recursive: true });
    const absolutePath = join(env.ota.storageDir, storagePath);
    await writeFile(absolutePath, input.buffer);

    const at = nowDateTime();
    const fragment = sqlInsertFirmware(
      {
        productId: input.productId,
        version,
        title: (input.title.trim() || `固件 ${version}`).slice(0, 128),
        description: input.description?.slice(0, 500) ?? null,
        fileName: (input.fileName || `${version}.bin`).slice(0, 255),
        storagePath,
        mimeType: (input.mimeType || 'application/octet-stream').slice(0, 128),
        sizeBytes: input.buffer.length,
        checksum,
        createdBy: operatorId,
      },
      at,
    );
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.getFirmware(result.insertId);
    } catch (error) {
      await unlink(absolutePath).catch(() => undefined);
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('该产品的固件版本已存在');
      }
      throw error;
    }
  }

  async removeFirmware(firmwareId: number): Promise<void> {
    const firmware = await this.getFirmware(firmwareId);
    const taskCount = await db.first<{ total: number }>(
      ...toArgs(sqlCountTasksByFirmware(firmwareId)),
    );
    if (Number(taskCount?.total ?? 0) > 0) {
      throw conflict('已有升级任务引用该固件，请归档或删除相关任务后再试');
    }
    const row = await db.first<FirmwareRow>(...toArgs(sqlSelectFirmwareById(firmwareId)));
    if (row) {
      await unlink(join(env.ota.storageDir, row.storage_path)).catch(() => undefined);
    }
    const fragment = sqlDeleteFirmware(firmwareId);
    await db.execute(fragment.sql, fragment.params);
    log.info({ firmwareId, version: firmware.version }, '固件包已删除');
  }

  async readFirmwareFile(firmwareId: number): Promise<{ row: FirmwareRow; buffer: Buffer }> {
    const row = await db.first<FirmwareRow>(...toArgs(sqlSelectFirmwareById(firmwareId)));
    if (!row) throw notFound('固件不存在');
    try {
      const buffer = await readFile(join(env.ota.storageDir, row.storage_path));
      return { row, buffer };
    } catch {
      throw notFound('固件文件丢失，请重新上传');
    }
  }

  async listTasks(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    status?: string;
    firmwareId?: number;
  }): Promise<Paginated<OtaTaskSummary>> {
    const { page, pageSize, offset } = normalizePage(query);
    const filters = {
      keyword: query.keyword,
      status: query.status,
      firmwareId: query.firmwareId,
    };
    const listFragment = sqlSelectOtaTasks(filters, pageSize, offset);
    const countFragment = sqlCountOtaTasks(filters);
    const [rows, countRow] = await Promise.all([
      db.rows<OtaTaskRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toTask), countRow?.total ?? 0, page, pageSize);
  }

  async getTask(taskId: number): Promise<OtaTaskDetail> {
    const row = await this.getTaskRow(taskId);
    const deviceFragment = sqlSelectOtaTaskDevices(taskId);
    const deviceRows = await db.rows<OtaTaskDeviceRow>(deviceFragment.sql, deviceFragment.params);
    return { ...toTask(row), devices: deviceRows.map(toTaskDevice) };
  }

  private async getTaskRow(taskId: number): Promise<OtaTaskRow> {
    const row = await db.first<OtaTaskRow>(...toArgs(sqlSelectOtaTaskById(taskId)));
    if (!row) throw notFound('升级任务不存在');
    return row;
  }

  async createTask(input: CreateOtaTaskInput, operatorId: number): Promise<OtaTaskDetail> {
    const firmware = await this.getFirmware(input.firmwareId);
    if (firmware.status !== 'active') throw badRequest('该固件已归档，无法创建升级任务');

    const productDevices = (
      await deviceService.exportDevices({ productId: firmware.productId })
    ).filter((device) => device.status !== 'disabled');

    let devices: DeviceItem[];
    if (input.targetType === 'device') {
      const wanted = new Set(input.deviceIds ?? []);
      if (wanted.size === 0) throw badRequest('请选择要升级的设备');
      if (wanted.size > 500) throw badRequest('单次最多选择 500 台设备');
      devices = productDevices.filter((device) => wanted.has(device.id));
      if (devices.length === 0) {
        throw badRequest('所选设备不属于该固件对应的产品，或设备已停用');
      }
    } else {
      devices = productDevices;
      if (devices.length === 0) throw badRequest('该产品下没有可升级的设备');
    }

    // 记录升级前版本与对应固件，供后续回滚使用
    const firmwareRows = await db.rows<FirmwareRow>(
      ...toArgs(sqlSelectFirmwaresByProduct(firmware.productId)),
    );
    const firmwareByVersion = new Map(firmwareRows.map((row) => [row.version, row.id]));

    const at = nowDateTime();
    const name = (input.name?.trim() || `${firmware.title} v${firmware.version}`).slice(0, 128);
    const targetDesc =
      input.targetType === 'product'
        ? `产品全部设备（${devices.length} 台）`
        : `指定设备（${devices.length} 台）`;

    const taskId = await db.transaction(async (conn) => {
      const taskFragment = sqlInsertOtaTask(
        {
          name,
          firmwareId: firmware.id,
          productId: firmware.productId,
          targetType: input.targetType,
          targetDesc,
          totalDevices: devices.length,
          rollbackTaskId: input.rollbackTaskId ?? null,
          createdBy: operatorId,
        },
        at,
      );
      const [result] = await conn.query(taskFragment.sql, taskFragment.params);
      const newTaskId = (result as { insertId: number }).insertId;

      for (const batch of chunk(devices, 200)) {
        const fragment = sqlInsertOtaTaskDevices(
          newTaskId,
          batch.map((device) => ({
            devicePk: device.id,
            deviceId: device.deviceId,
            deviceName: device.deviceName,
            productKey: device.productKey,
            previousVersion: device.firmwareVersion,
            previousFirmwareId: device.firmwareVersion
              ? (firmwareByVersion.get(device.firmwareVersion) ?? null)
              : null,
          })),
          at,
        );
        await conn.query(fragment.sql, fragment.params);
      }
      return newTaskId;
    });

    const task = await this.getTaskRow(taskId);
    await this.dispatchOnlineDevices(task, firmware);
    await this.refreshTask(taskId);
    log.info({ taskId, devices: devices.length, firmware: firmware.version }, 'OTA 任务已创建');
    return this.getTask(taskId);
  }

  /** 对任务中在线且仍为 pending 的设备下发升级通知 */
  private async dispatchOnlineDevices(task: OtaTaskRow, firmware: FirmwareItem): Promise<void> {
    const fragment = sqlSelectOtaTaskDevices(task.id);
    const rows = await db.rows<OtaTaskDeviceRow>(fragment.sql, fragment.params);
    const devices = await deviceService.exportDevices({ productId: task.product_id });
    const onlineMap = new Map(devices.map((device) => [device.id, device.status === 'online']));
    for (const batch of chunk(
      rows.filter((row) => row.status === 'pending' && onlineMap.get(row.device_pk)),
      20,
    )) {
      await Promise.all(
        batch.map((row) =>
          this.publishOtaToDevice({
            taskId: task.id,
            taskDeviceId: row.id,
            deviceId: row.device_id,
            productKey: row.product_key,
            firmwareId: firmware.id,
            version: firmware.version,
            title: firmware.title,
            fileName: firmware.fileName,
            sizeBytes: firmware.sizeBytes,
            checksum: firmware.checksum,
            previousVersion: row.previous_version,
            rollbackTaskId: task.rollback_task_id,
          }),
        ),
      );
    }
  }

  private async publishOtaToDevice(target: {
    taskId: number;
    taskDeviceId: number;
    deviceId: string;
    productKey: string;
    firmwareId: number;
    version: string;
    title: string;
    fileName: string;
    sizeBytes: number;
    checksum: string;
    previousVersion: string | null;
    rollbackTaskId: number | null;
  }): Promise<void> {
    const at = nowDateTime();
    try {
      await publishDownlink(thingTopics.otaUpgrade(target.productKey, target.deviceId), {
        id: `ota-${target.taskId}-${target.taskDeviceId}`,
        taskId: target.taskId,
        taskDeviceId: target.taskDeviceId,
        version: target.version,
        title: target.title,
        fileName: target.fileName,
        size: target.sizeBytes,
        checksum: target.checksum,
        url: buildDownloadUrl(target.firmwareId),
        previousVersion: target.previousVersion,
        rollback: target.rollbackTaskId !== null,
        ts: Date.now(),
      });
      const fragment = sqlUpdateOtaTaskDevice(
        target.taskDeviceId,
        {
          status: 'dispatched',
          progress: 0,
          error: null,
          dispatchedAt: at,
          finishedAt: null,
          incrementAttempts: true,
        },
        at,
      );
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'MQTT 下发失败';
      const fragment = sqlUpdateOtaTaskDevice(
        target.taskDeviceId,
        {
          status: 'failed',
          error: message.slice(0, 500),
          finishedAt: at,
        },
        at,
      );
      await db.execute(fragment.sql, fragment.params);
      log.warn(
        { taskId: target.taskId, deviceId: target.deviceId, err: error },
        'OTA 升级通知下发失败',
      );
    }
  }

  async retryTask(taskId: number): Promise<OtaTaskDetail> {
    const task = await this.getTaskRow(taskId);
    if (task.status === 'running' || task.status === 'pending') {
      throw badRequest('任务仍在执行中，请稍后再重试');
    }
    if (task.status === 'canceled') throw badRequest('已取消的任务不能重试');
    const at = nowDateTime();
    const resetFragment = sqlResetFailedOtaDevices(taskId, at);
    const result = await db.execute(resetFragment.sql, resetFragment.params);
    if (result.affectedRows === 0) throw badRequest('没有失败或超时的设备需要重试');

    const taskFragment = sqlUpdateOtaTask(taskId, { status: 'running', finishedAt: null }, at);
    await db.execute(taskFragment.sql, taskFragment.params);

    const firmware = await this.getFirmware(task.firmware_id);
    await this.dispatchOnlineDevices(task, firmware);
    await this.refreshTask(taskId);
    return this.getTask(taskId);
  }

  async cancelTask(taskId: number): Promise<OtaTaskDetail> {
    const task = await this.getTaskRow(taskId);
    if (task.status !== 'running' && task.status !== 'pending') {
      throw badRequest('只有进行中的任务可以取消');
    }
    const at = nowDateTime();
    const skipFragment = sqlSkipNonTerminalOtaDevices(taskId, at);
    await db.execute(skipFragment.sql, skipFragment.params);
    const taskFragment = sqlUpdateOtaTask(
      taskId,
      { status: 'canceled', finishedAt: at, pendingCount: 0 },
      at,
    );
    await db.execute(taskFragment.sql, taskFragment.params);
    return this.getTask(taskId);
  }

  async rollbackTask(
    taskId: number,
    input: { firmwareId?: number },
    operatorId: number,
  ): Promise<OtaTaskDetail> {
    const task = await this.getTaskRow(taskId);
    const succeeded = await db.rows<OtaTaskDeviceRow>(
      ...toArgs(sqlSelectSucceededOtaDevices(taskId)),
    );
    if (succeeded.length === 0) throw badRequest('该任务没有升级成功的设备，无法回滚');

    let targetFirmwareId = input.firmwareId;
    if (targetFirmwareId === undefined) {
      const counts = new Map<number, number>();
      for (const device of succeeded) {
        if (!device.previous_firmware_id) continue;
        counts.set(device.previous_firmware_id, (counts.get(device.previous_firmware_id) ?? 0) + 1);
      }
      const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
      if (!best) {
        throw badRequest('未记录设备升级前的固件版本，请手动指定回滚固件');
      }
      targetFirmwareId = best[0];
    }

    const targetFirmware = await this.getFirmware(targetFirmwareId);
    if (targetFirmware.productId !== task.product_id) {
      throw badRequest('回滚固件必须与原任务属于同一产品');
    }
    if (targetFirmwareId === task.firmware_id) {
      throw badRequest('回滚固件不能与当前任务固件相同');
    }

    const deviceIds = succeeded
      .filter((device) =>
        input.firmwareId !== undefined ? true : device.previous_firmware_id === targetFirmwareId,
      )
      .map((device) => device.device_pk);
    if (deviceIds.length === 0) {
      throw badRequest('没有可回滚到该固件版本的设备');
    }

    return this.createTask(
      {
        name: `回滚 · ${task.name} → v${targetFirmware.version}`,
        firmwareId: targetFirmware.id,
        targetType: 'device',
        deviceIds,
        rollbackTaskId: task.id,
      },
      operatorId,
    );
  }

  async handleProgress(device: DeviceItem, payload: OtaProgressPayload): Promise<void> {
    const taskId = Number(payload.taskId);
    if (!Number.isInteger(taskId) || taskId <= 0) return;
    const task = await db.first<OtaTaskRow>(...toArgs(sqlSelectOtaTaskById(taskId)));
    if (!task) {
      log.warn({ deviceId: device.deviceId, taskId }, '忽略未知任务的 OTA 进度');
      return;
    }
    if (task.status === 'canceled') return;

    let deviceRow: OtaTaskDeviceRow | null = null;
    if (payload.taskDeviceId) {
      const row = await db.first<OtaTaskDeviceRow>(
        ...toArgs(sqlSelectOtaTaskDeviceById(Number(payload.taskDeviceId))),
      );
      if (row && row.task_id === taskId && row.device_pk === device.id) deviceRow = row;
    }
    if (!deviceRow) {
      const row = await db.first<OtaTaskDeviceRow>(
        ...toArgs(sqlSelectOtaTaskDeviceForDevice(taskId, device.id)),
      );
      deviceRow = row;
    }
    if (!deviceRow) {
      log.warn({ deviceId: device.deviceId, taskId }, 'OTA 进度与任务设备不匹配');
      return;
    }
    if (deviceRow.status === 'success') return;

    const status = payload.status;
    if (!['downloading', 'installing', 'success', 'failed'].includes(status)) return;

    const rawProgress = Number(payload.progress);
    const progress = Number.isFinite(rawProgress)
      ? Math.max(0, Math.min(100, Math.round(rawProgress)))
      : deviceRow.progress;
    const terminal = status === 'success' || status === 'failed';
    const at = nowDateTime();

    const fragment = sqlUpdateOtaTaskDevice(
      deviceRow.id,
      {
        status,
        progress: status === 'success' ? 100 : Math.max(progress, deviceRow.progress),
        error: status === 'failed' ? (payload.error ?? '设备上报升级失败').slice(0, 500) : null,
        finishedAt: terminal ? at : null,
      },
      at,
    );
    await db.execute(fragment.sql, fragment.params);

    if (status === 'success') {
      await deviceService.updateFirmwareVersion(device.deviceId, task.firmware_version);
      log.info(
        { deviceId: device.deviceId, taskId, version: task.firmware_version },
        '设备固件升级成功',
      );
    } else if (status === 'failed') {
      log.warn({ deviceId: device.deviceId, taskId, error: payload.error }, '设备固件升级失败');
    }

    await this.refreshTask(taskId);
  }

  /** 重新聚合任务计数与状态 */
  private async refreshTask(taskId: number): Promise<void> {
    const task = await db.first<OtaTaskRow>(...toArgs(sqlSelectOtaTaskById(taskId)));
    if (!task || task.status === 'canceled') return;

    const fragment = sqlSelectOtaStatusCounts(taskId);
    const rows = await db.rows<{ status: OtaDeviceStatus; total: number }>(
      fragment.sql,
      fragment.params,
    );
    const counts = new Map<OtaDeviceStatus, number>();
    for (const row of rows) counts.set(row.status, Number(row.total));

    const success = counts.get('success') ?? 0;
    const failed = (counts.get('failed') ?? 0) + (counts.get('timeout') ?? 0);
    const pending =
      (counts.get('pending') ?? 0) +
      (counts.get('dispatched') ?? 0) +
      (counts.get('downloading') ?? 0) +
      (counts.get('installing') ?? 0);
    const skipped = counts.get('skipped') ?? 0;
    const total = success + failed + pending + skipped;

    let status: OtaTaskStatus = 'running';
    if (pending > 0) status = 'running';
    else if (failed === 0 && success > 0) status = 'success';
    else if (success === 0) status = 'failed';
    else status = 'partial';

    const at = nowDateTime();
    const updateFragment = sqlUpdateOtaTask(
      taskId,
      {
        status,
        successCount: success,
        failedCount: failed,
        pendingCount: pending,
        finishedAt: pending === 0 && total > 0 ? at : null,
      },
      at,
    );
    await db.execute(updateFragment.sql, updateFragment.params);
  }

  /** 设备上线后补发其待执行的 OTA 任务（事件中的设备状态可能是上线前的快照，不再校验） */
  async dispatchPendingForDevice(device: DeviceItem): Promise<void> {
    const fragment = sqlSelectPendingOtaDevicesByDevice(device.id);
    const rows = await db.rows<OtaPendingDeviceRow>(fragment.sql, fragment.params);
    if (rows.length === 0) return;
    const affectedTasks = new Set<number>();
    for (const row of rows) {
      await this.publishOtaToDevice({
        taskId: row.task_id,
        taskDeviceId: row.id,
        deviceId: row.device_id,
        productKey: row.product_key,
        firmwareId: row.firmware_id,
        version: row.firmware_version,
        title: row.firmware_title,
        fileName: row.file_name,
        sizeBytes: Number(row.size_bytes),
        checksum: row.checksum,
        previousVersion: row.previous_version,
        rollbackTaskId: row.rollback_task_id,
      });
      affectedTasks.add(row.task_id);
    }
    for (const taskId of affectedTasks) {
      await this.refreshTask(taskId).catch((error) =>
        log.warn({ err: error, taskId }, 'OTA 任务计数刷新失败'),
      );
    }
  }

  /** 后台巡检：长时间无进度的设备标记超时，并刷新任务状态 */
  async sweepTimeouts(): Promise<number> {
    const cutoff = formatDateTime(new Date(Date.now() - env.ota.timeoutMinutes * 60_000));
    const staleFragment = sqlSelectStaleOtaTaskIds(cutoff);
    const staleTasks = await db.rows<{ task_id: number }>(staleFragment.sql, staleFragment.params);
    if (staleTasks.length === 0) return 0;
    const at = nowDateTime();
    const expireFragment = sqlExpireStaleOtaDevices(cutoff, at);
    const result = await db.execute(expireFragment.sql, expireFragment.params);
    for (const row of staleTasks) {
      await this.refreshTask(Number(row.task_id)).catch((error) =>
        log.warn({ err: error, taskId: row.task_id }, 'OTA 超时任务刷新失败'),
      );
    }
    if (result.affectedRows > 0) {
      log.warn({ count: result.affectedRows }, 'OTA 设备升级超时已标记');
    }
    return result.affectedRows;
  }

  /** 注册设备上线补发与进度上报监听（仅注册一次） */
  start(): void {
    if (this.started) return;
    this.started = true;
    events.on(PlatformEvents.DEVICE_ONLINE, (device: DeviceItem) => {
      void this.dispatchPendingForDevice(device).catch((error) =>
        log.warn({ err: error, deviceId: device.deviceId }, 'OTA 上线补发失败'),
      );
    });
    events.on(PlatformEvents.OTA_PROGRESS, (event: OtaProgressEvent) => {
      void this.handleProgress(event.device, event.payload).catch((error) =>
        log.warn({ err: error, deviceId: event.device.deviceId }, 'OTA 进度处理失败'),
      );
    });
  }
}

export const otaService = new OtaService();
