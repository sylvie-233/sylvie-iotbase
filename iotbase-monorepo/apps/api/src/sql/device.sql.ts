import type { SqlFragment } from '@iotbase/db';
import { escapeLike } from '@iotbase/utils';

export interface DeviceRow {
  id: number;
  product_id: number;
  device_id: string;
  device_name: string;
  secret_hash: string;
  status: string;
  tags: unknown;
  remark: string | null;
  firmware_version: string | null;
  last_seen_at: string | null;
  last_ip: string | null;
  group_id: number | null;
  created_at: string;
  updated_at: string;
  product_key: string;
  product_name: string;
  group_name: string | null;
}

export interface DeviceShadowRow {
  device_pk: number;
  desired: unknown;
  reported: unknown;
  version: number;
  updated_at: string;
}

const DEVICE_SELECT = `
  SELECT d.*, p.product_key, p.name AS product_name, g.name AS group_name
  FROM iot_device d
  JOIN iot_product p ON p.id = d.product_id
  LEFT JOIN iot_device_group g ON g.id = d.group_id
`;

export interface DeviceFilters {
  keyword?: string;
  productId?: number;
  status?: string;
  /** -1 表示未分组，其余为分组 id */
  groupId?: number;
}

function deviceFilters(query: DeviceFilters): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (query.keyword) {
    clauses.push("(d.device_name LIKE ? ESCAPE '\\\\' OR d.device_id LIKE ? ESCAPE '\\\\')");
    const like = `%${escapeLike(query.keyword)}%`;
    params.push(like, like);
  }
  if (query.productId) {
    clauses.push('d.product_id = ?');
    params.push(query.productId);
  }
  if (query.status) {
    clauses.push('d.status = ?');
    params.push(query.status);
  }
  if (query.groupId !== undefined && query.groupId !== null) {
    if (query.groupId === -1) {
      clauses.push('d.group_id IS NULL');
    } else {
      clauses.push('d.group_id = ?');
      params.push(query.groupId);
    }
  }
  return { where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export const sqlSelectDevices = (
  query: DeviceFilters,
  limit: number,
  offset: number,
): SqlFragment => {
  const { where, params } = deviceFilters(query);
  return {
    sql: `${DEVICE_SELECT} ${where} ORDER BY d.id DESC LIMIT ? OFFSET ?`,
    params: [...params, limit, offset],
  };
};

export const sqlCountDevices = (query: DeviceFilters): SqlFragment => {
  const { where, params } = deviceFilters(query);
  return {
    sql: `SELECT COUNT(*) AS total FROM iot_device d ${where}`,
    params,
  };
};

/** 导出设备清单（最多 5000 条，独立于分页上限） */
export const sqlExportDevices = (query: DeviceFilters, limit = 5000): SqlFragment => {
  const { where, params } = deviceFilters(query);
  return {
    sql: `${DEVICE_SELECT} ${where} ORDER BY d.id DESC LIMIT ?`,
    params: [...params, limit],
  };
};

export const sqlSelectDeviceById = (id: number): SqlFragment => ({
  sql: `${DEVICE_SELECT} WHERE d.id = ? LIMIT 1`,
  params: [id],
});

export const sqlSelectDeviceByDeviceId = (deviceId: string): SqlFragment => ({
  sql: `${DEVICE_SELECT} WHERE d.device_id = ? LIMIT 1`,
  params: [deviceId],
});

/** 在线但心跳超时的设备（离线巡检） */
export const sqlSelectStaleOnlineDevices = (cutoff: string): SqlFragment => ({
  sql: `${DEVICE_SELECT} WHERE d.status = 'online' AND d.last_seen_at IS NOT NULL AND d.last_seen_at < ?`,
  params: [cutoff],
});

export const sqlInsertDevice = (
  productId: number,
  deviceId: string,
  deviceName: string,
  secretHash: string,
  tags: string[],
  remark: string | null,
  groupId: number | null,
  createdBy: number | null,
  at: string,
): SqlFragment => ({
  sql: `INSERT INTO iot_device
        (product_id, device_id, device_name, secret_hash, status, tags, remark, group_id, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'inactive', ?, ?, ?, ?, ?, ?)`,
  params: [
    productId,
    deviceId,
    deviceName,
    secretHash,
    JSON.stringify(tags),
    remark,
    groupId,
    createdBy,
    at,
    at,
  ],
});

export const sqlInsertShadow = (devicePk: number, at: string): SqlFragment => ({
  sql: `INSERT INTO iot_device_shadow (device_pk, desired, reported, version, updated_at)
        VALUES (?, '{}', '{}', 0, ?)
        ON DUPLICATE KEY UPDATE device_pk = device_pk`,
  params: [devicePk, at],
});

export const sqlUpdateDevice = (
  id: number,
  fields: {
    deviceName?: string;
    remark?: string | null;
    tags?: string[];
    groupId?: number | null;
  },
  at: string,
): SqlFragment => {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (fields.deviceName !== undefined) {
    sets.push('device_name = ?');
    params.push(fields.deviceName);
  }
  if (fields.remark !== undefined) {
    sets.push('remark = ?');
    params.push(fields.remark);
  }
  if (fields.tags !== undefined) {
    sets.push('tags = ?');
    params.push(JSON.stringify(fields.tags));
  }
  if (fields.groupId !== undefined) {
    sets.push('group_id = ?');
    params.push(fields.groupId);
  }
  sets.push('updated_at = ?');
  params.push(at, id);
  return { sql: `UPDATE iot_device SET ${sets.join(', ')} WHERE id = ?`, params };
};

export const sqlUpdateDeviceStatus = (id: number, status: string, at: string): SqlFragment => ({
  sql: 'UPDATE iot_device SET status = ?, updated_at = ? WHERE id = ?',
  params: [status, at, id],
});

export const sqlUpdateDeviceStatusByDeviceId = (
  deviceId: string,
  status: string,
  at: string,
): SqlFragment => ({
  sql: 'UPDATE iot_device SET status = ?, updated_at = ? WHERE device_id = ?',
  params: [status, at, deviceId],
});

export const sqlUpdateDeviceSecret = (id: number, secretHash: string, at: string): SqlFragment => ({
  sql: 'UPDATE iot_device SET secret_hash = ?, updated_at = ? WHERE id = ?',
  params: [secretHash, at, id],
});

export const sqlDeleteDevice = (id: number): SqlFragment => ({
  sql: 'DELETE FROM iot_device WHERE id = ?',
  params: [id],
});

export const sqlDeleteShadow = (devicePk: number): SqlFragment => ({
  sql: 'DELETE FROM iot_device_shadow WHERE device_pk = ?',
  params: [devicePk],
});

export const sqlSelectShadow = (devicePk: number): SqlFragment => ({
  sql: 'SELECT * FROM iot_device_shadow WHERE device_pk = ? LIMIT 1',
  params: [devicePk],
});

/** 合并期望值（JSON_MERGE_PATCH 语义）并递增版本 */
export const sqlMergeDesired = (devicePk: number, desired: unknown, at: string): SqlFragment => ({
  sql: `INSERT INTO iot_device_shadow (device_pk, desired, reported, version, updated_at)
        VALUES (?, ?, '{}', 1, ?)
        ON DUPLICATE KEY UPDATE
          desired = JSON_MERGE_PATCH(COALESCE(desired, '{}'), CAST(? AS JSON)),
          version = version + 1,
          updated_at = ?`,
  params: [devicePk, JSON.stringify(desired), at, JSON.stringify(desired), at],
});

/** 合并上报值（设备属性上报时由接入层调用） */
export const sqlMergeReported = (devicePk: number, reported: unknown, at: string): SqlFragment => ({
  sql: `INSERT INTO iot_device_shadow (device_pk, desired, reported, version, updated_at)
        VALUES (?, '{}', ?, 1, ?)
        ON DUPLICATE KEY UPDATE
          reported = JSON_MERGE_PATCH(COALESCE(reported, '{}'), CAST(? AS JSON)),
          version = version + 1,
          updated_at = ?`,
  params: [devicePk, JSON.stringify(reported), at, JSON.stringify(reported), at],
});

export const sqlUpdateDeviceFirmware = (
  deviceId: string,
  version: string,
  at: string,
): SqlFragment => ({
  sql: 'UPDATE iot_device SET firmware_version = ?, updated_at = ? WHERE device_id = ?',
  params: [version, at, deviceId],
});

export const sqlUpdateLastSeen = (
  deviceId: string,
  at: string,
  ip: string | null,
): SqlFragment => ({
  sql: 'UPDATE iot_device SET last_seen_at = ?, last_ip = COALESCE(?, last_ip) WHERE device_id = ?',
  params: [at, ip, deviceId],
});

export const sqlCountDevicesByProduct = (productId: number): SqlFragment => ({
  sql: 'SELECT COUNT(*) AS total FROM iot_device WHERE product_id = ?',
  params: [productId],
});
