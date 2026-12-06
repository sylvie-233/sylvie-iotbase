import type { SqlFragment } from '@iotbase/db';

export interface FirmwareRow {
  id: number;
  product_id: number;
  product_name: string;
  product_key: string;
  version: string;
  title: string;
  description: string | null;
  file_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  checksum: string;
  status: 'active' | 'archived';
  created_at: string;
  updated_at: string;
}

const FIRMWARE_COLUMNS = `f.*, p.name AS product_name, p.product_key`;

function firmwareFilter(filters: { productId?: number; keyword?: string; status?: string }): {
  where: string;
  params: unknown[];
} {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filters.productId) {
    conditions.push('f.product_id = ?');
    params.push(filters.productId);
  }
  if (filters.status) {
    conditions.push('f.status = ?');
    params.push(filters.status);
  }
  if (filters.keyword) {
    const like = `%${filters.keyword}%`;
    conditions.push('(f.version LIKE ? OR f.title LIKE ? OR f.description LIKE ?)');
    params.push(like, like, like);
  }
  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export function sqlSelectFirmwares(
  filters: { productId?: number; keyword?: string; status?: string },
  limit: number,
  offset: number,
): SqlFragment {
  const filter = firmwareFilter(filters);
  return {
    sql: `SELECT ${FIRMWARE_COLUMNS} FROM iot_firmware f
          JOIN iot_product p ON p.id = f.product_id
          ${filter.where}
          ORDER BY f.created_at DESC, f.id DESC LIMIT ? OFFSET ?`,
    params: [...filter.params, limit, offset],
  };
}

export function sqlCountFirmwares(filters: {
  productId?: number;
  keyword?: string;
  status?: string;
}): SqlFragment {
  const filter = firmwareFilter(filters);
  return {
    sql: `SELECT COUNT(*) AS total FROM iot_firmware f ${filter.where}`,
    params: filter.params,
  };
}

export function sqlSelectFirmwareById(id: number): SqlFragment {
  return {
    sql: `SELECT ${FIRMWARE_COLUMNS} FROM iot_firmware f
          JOIN iot_product p ON p.id = f.product_id
          WHERE f.id = ? LIMIT 1`,
    params: [id],
  };
}

export function sqlSelectFirmwaresByProduct(productId: number): SqlFragment {
  return {
    sql: `SELECT ${FIRMWARE_COLUMNS} FROM iot_firmware f
          JOIN iot_product p ON p.id = f.product_id
          WHERE f.product_id = ? ORDER BY f.created_at DESC`,
    params: [productId],
  };
}

export function sqlInsertFirmware(
  input: {
    productId: number;
    version: string;
    title: string;
    description: string | null;
    fileName: string;
    storagePath: string;
    mimeType: string;
    sizeBytes: number;
    checksum: string;
    createdBy: number | null;
  },
  at: string,
): SqlFragment {
  return {
    sql: `INSERT INTO iot_firmware
            (product_id, version, title, description, file_name, storage_path, mime_type,
             size_bytes, checksum, status, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    params: [
      input.productId,
      input.version,
      input.title,
      input.description,
      input.fileName,
      input.storagePath,
      input.mimeType,
      input.sizeBytes,
      input.checksum,
      input.createdBy,
      at,
      at,
    ],
  };
}

export function sqlDeleteFirmware(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_firmware WHERE id = ?', params: [id] };
}

export function sqlCountTasksByFirmware(firmwareId: number): SqlFragment {
  return {
    sql: 'SELECT COUNT(*) AS total FROM iot_ota_task WHERE firmware_id = ?',
    params: [firmwareId],
  };
}

export interface OtaTaskRow {
  id: number;
  name: string;
  firmware_id: number;
  firmware_version: string;
  firmware_title: string;
  product_id: number;
  product_name: string;
  product_key: string;
  target_type: 'product' | 'device';
  target_desc: string | null;
  status: 'pending' | 'running' | 'success' | 'failed' | 'partial' | 'canceled';
  total_devices: number;
  success_count: number;
  failed_count: number;
  pending_count: number;
  rollback_task_id: number | null;
  created_by: number | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

const TASK_COLUMNS = `t.*, f.version AS firmware_version, f.title AS firmware_title,
  p.name AS product_name, p.product_key`;

function taskFilter(filters: { status?: string; firmwareId?: number; keyword?: string }): {
  where: string;
  params: unknown[];
} {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filters.status) {
    conditions.push('t.status = ?');
    params.push(filters.status);
  }
  if (filters.firmwareId) {
    conditions.push('t.firmware_id = ?');
    params.push(filters.firmwareId);
  }
  if (filters.keyword) {
    const like = `%${filters.keyword}%`;
    conditions.push('(t.name LIKE ? OR f.version LIKE ? OR p.name LIKE ?)');
    params.push(like, like, like);
  }
  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export function sqlSelectOtaTasks(
  filters: { status?: string; firmwareId?: number; keyword?: string },
  limit: number,
  offset: number,
): SqlFragment {
  const filter = taskFilter(filters);
  return {
    sql: `SELECT ${TASK_COLUMNS} FROM iot_ota_task t
          JOIN iot_firmware f ON f.id = t.firmware_id
          JOIN iot_product p ON p.id = t.product_id
          ${filter.where}
          ORDER BY t.created_at DESC, t.id DESC LIMIT ? OFFSET ?`,
    params: [...filter.params, limit, offset],
  };
}

export function sqlCountOtaTasks(filters: {
  status?: string;
  firmwareId?: number;
  keyword?: string;
}): SqlFragment {
  const filter = taskFilter(filters);
  return {
    sql: `SELECT COUNT(*) AS total FROM iot_ota_task t
          JOIN iot_firmware f ON f.id = t.firmware_id
          JOIN iot_product p ON p.id = t.product_id
          ${filter.where}`,
    params: filter.params,
  };
}

export function sqlSelectOtaTaskById(id: number): SqlFragment {
  return {
    sql: `SELECT ${TASK_COLUMNS} FROM iot_ota_task t
          JOIN iot_firmware f ON f.id = t.firmware_id
          JOIN iot_product p ON p.id = t.product_id
          WHERE t.id = ? LIMIT 1`,
    params: [id],
  };
}

export function sqlInsertOtaTask(
  input: {
    name: string;
    firmwareId: number;
    productId: number;
    targetType: 'product' | 'device';
    targetDesc: string | null;
    totalDevices: number;
    rollbackTaskId: number | null;
    createdBy: number | null;
  },
  at: string,
): SqlFragment {
  return {
    sql: `INSERT INTO iot_ota_task
            (name, firmware_id, product_id, target_type, target_desc, status,
             total_devices, pending_count, rollback_task_id, created_by, started_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.name,
      input.firmwareId,
      input.productId,
      input.targetType,
      input.targetDesc,
      input.totalDevices,
      input.totalDevices,
      input.rollbackTaskId,
      input.createdBy,
      at,
      at,
      at,
    ],
  };
}

export function sqlUpdateOtaTask(
  id: number,
  patch: {
    status?: string;
    successCount?: number;
    failedCount?: number;
    pendingCount?: number;
    startedAt?: string | null;
    finishedAt?: string | null;
  },
  at: string,
): SqlFragment {
  const sets = ['updated_at = ?'];
  const params: unknown[] = [at];
  if (patch.status !== undefined) {
    sets.push('status = ?');
    params.push(patch.status);
  }
  if (patch.successCount !== undefined) {
    sets.push('success_count = ?');
    params.push(patch.successCount);
  }
  if (patch.failedCount !== undefined) {
    sets.push('failed_count = ?');
    params.push(patch.failedCount);
  }
  if (patch.pendingCount !== undefined) {
    sets.push('pending_count = ?');
    params.push(patch.pendingCount);
  }
  if (patch.startedAt !== undefined) {
    sets.push('started_at = ?');
    params.push(patch.startedAt);
  }
  if (patch.finishedAt !== undefined) {
    sets.push('finished_at = ?');
    params.push(patch.finishedAt);
  }
  params.push(id);
  return { sql: `UPDATE iot_ota_task SET ${sets.join(', ')} WHERE id = ?`, params };
}

export interface OtaTaskDeviceRow {
  id: number;
  task_id: number;
  device_pk: number;
  device_id: string;
  device_name: string;
  product_key: string;
  previous_version: string | null;
  previous_firmware_id: number | null;
  status:
    | 'pending'
    | 'dispatched'
    | 'downloading'
    | 'installing'
    | 'success'
    | 'failed'
    | 'timeout'
    | 'skipped';
  progress: number;
  attempts: number;
  error: string | null;
  dispatched_at: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OtaTaskDeviceInput {
  devicePk: number;
  deviceId: string;
  deviceName: string;
  productKey: string;
  previousVersion: string | null;
  previousFirmwareId: number | null;
}

/** 批量插入任务设备明细（每批由调用方控制大小） */
export function sqlInsertOtaTaskDevices(
  taskId: number,
  devices: OtaTaskDeviceInput[],
  at: string,
): SqlFragment {
  const placeholders = devices.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
  const params: unknown[] = [];
  for (const device of devices) {
    params.push(
      taskId,
      device.devicePk,
      device.deviceId,
      device.deviceName,
      device.productKey,
      device.previousVersion,
      device.previousFirmwareId,
      'pending',
      0,
      0,
      at,
    );
  }
  return {
    sql: `INSERT INTO iot_ota_task_device
            (task_id, device_pk, device_id, device_name, product_key, previous_version,
             previous_firmware_id, status, progress, attempts, created_at)
          VALUES ${placeholders}`,
    params,
  };
}

export function sqlSelectOtaTaskDevices(taskId: number): SqlFragment {
  return {
    sql: 'SELECT * FROM iot_ota_task_device WHERE task_id = ? ORDER BY id ASC',
    params: [taskId],
  };
}

export function sqlSelectOtaTaskDeviceForDevice(taskId: number, devicePk: number): SqlFragment {
  return {
    sql: 'SELECT * FROM iot_ota_task_device WHERE task_id = ? AND device_pk = ? LIMIT 1',
    params: [taskId, devicePk],
  };
}

export function sqlSelectOtaTaskDeviceById(id: number): SqlFragment {
  return { sql: 'SELECT * FROM iot_ota_task_device WHERE id = ? LIMIT 1', params: [id] };
}

export interface OtaPendingDeviceRow extends OtaTaskDeviceRow {
  firmware_id: number;
  firmware_version: string;
  firmware_title: string;
  file_name: string;
  size_bytes: number;
  checksum: string;
  rollback_task_id: number | null;
}

export function sqlSelectPendingOtaDevicesByDevice(devicePk: number): SqlFragment {
  return {
    sql: `SELECT d.*, t.firmware_id, t.rollback_task_id,
                 f.version AS firmware_version, f.title AS firmware_title,
                 f.file_name, f.size_bytes, f.checksum
          FROM iot_ota_task_device d
          JOIN iot_ota_task t ON t.id = d.task_id
          JOIN iot_firmware f ON f.id = t.firmware_id
          WHERE d.device_pk = ? AND d.status = 'pending' AND t.status = 'running'
          ORDER BY d.id ASC`,
    params: [devicePk],
  };
}

export function sqlUpdateOtaTaskDevice(
  id: number,
  patch: {
    status?: string;
    progress?: number;
    error?: string | null;
    dispatchedAt?: string | null;
    finishedAt?: string | null;
    incrementAttempts?: boolean;
  },
  at: string,
): SqlFragment {
  const sets = ['updated_at = ?'];
  const params: unknown[] = [at];
  if (patch.status !== undefined) {
    sets.push('status = ?');
    params.push(patch.status);
  }
  if (patch.progress !== undefined) {
    sets.push('progress = ?');
    params.push(patch.progress);
  }
  if (patch.error !== undefined) {
    sets.push('error = ?');
    params.push(patch.error);
  }
  if (patch.dispatchedAt !== undefined) {
    sets.push('dispatched_at = ?');
    params.push(patch.dispatchedAt);
  }
  if (patch.finishedAt !== undefined) {
    sets.push('finished_at = ?');
    params.push(patch.finishedAt);
  }
  if (patch.incrementAttempts) {
    sets.push('attempts = attempts + 1');
  }
  params.push(id);
  return { sql: `UPDATE iot_ota_task_device SET ${sets.join(', ')} WHERE id = ?`, params };
}

export function sqlResetFailedOtaDevices(taskId: number, at: string): SqlFragment {
  return {
    sql: `UPDATE iot_ota_task_device
          SET status = 'pending', progress = 0, error = NULL,
              dispatched_at = NULL, finished_at = NULL, updated_at = ?
          WHERE task_id = ? AND status IN ('failed', 'timeout')`,
    params: [at, taskId],
  };
}

export function sqlSkipNonTerminalOtaDevices(taskId: number, at: string): SqlFragment {
  return {
    sql: `UPDATE iot_ota_task_device
          SET status = 'skipped', finished_at = ?, updated_at = ?
          WHERE task_id = ? AND status IN ('pending', 'dispatched', 'downloading', 'installing')`,
    params: [at, at, taskId],
  };
}

export function sqlSelectOtaStatusCounts(taskId: number): SqlFragment {
  return {
    sql: 'SELECT status, COUNT(*) AS total FROM iot_ota_task_device WHERE task_id = ? GROUP BY status',
    params: [taskId],
  };
}

export function sqlSelectStaleOtaTaskIds(cutoff: string): SqlFragment {
  return {
    sql: `SELECT DISTINCT task_id FROM iot_ota_task_device
          WHERE status IN ('dispatched', 'downloading', 'installing') AND updated_at < ?`,
    params: [cutoff],
  };
}

export function sqlExpireStaleOtaDevices(cutoff: string, at: string): SqlFragment {
  return {
    sql: `UPDATE iot_ota_task_device
          SET status = 'timeout', error = '升级超时（设备长时间未上报进度）', finished_at = ?, updated_at = ?
          WHERE status IN ('dispatched', 'downloading', 'installing') AND updated_at < ?`,
    params: [at, at, cutoff],
  };
}

export function sqlSelectSucceededOtaDevices(taskId: number): SqlFragment {
  return {
    sql: `SELECT * FROM iot_ota_task_device
          WHERE task_id = ? AND status = 'success' ORDER BY id ASC`,
    params: [taskId],
  };
}
