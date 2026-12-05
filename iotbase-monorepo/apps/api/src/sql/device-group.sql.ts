import type { SqlFragment } from '@iotbase/db';

export interface DeviceGroupRow {
  id: number;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
  device_count?: number;
}

const GROUP_SELECT = `
  SELECT g.*,
         (SELECT COUNT(*) FROM iot_device d WHERE d.group_id = g.id) AS device_count
  FROM iot_device_group g
`;

export const sqlSelectDeviceGroups = (): SqlFragment => ({
  sql: `${GROUP_SELECT} ORDER BY g.id ASC`,
  params: [],
});

export const sqlSelectDeviceGroupById = (id: number): SqlFragment => ({
  sql: `${GROUP_SELECT} WHERE g.id = ? LIMIT 1`,
  params: [id],
});

export const sqlSelectDeviceGroupByName = (name: string): SqlFragment => ({
  sql: 'SELECT id, name FROM iot_device_group WHERE name = ? LIMIT 1',
  params: [name],
});

export const sqlInsertDeviceGroup = (
  name: string,
  description: string | null,
  createdBy: number | null,
  at: string,
): SqlFragment => ({
  sql: `INSERT INTO iot_device_group (name, description, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)`,
  params: [name, description, createdBy, at, at],
});

export const sqlUpdateDeviceGroup = (
  id: number,
  name: string,
  description: string | null,
  at: string,
): SqlFragment => ({
  sql: 'UPDATE iot_device_group SET name = ?, description = ?, updated_at = ? WHERE id = ?',
  params: [name, description, at, id],
});

export const sqlDeleteDeviceGroup = (id: number): SqlFragment => ({
  sql: 'DELETE FROM iot_device_group WHERE id = ?',
  params: [id],
});

/** 删除分组前先解绑设备，避免设备指向已删除的分组 */
export const sqlDetachGroupDevices = (groupId: number, at: string): SqlFragment => ({
  sql: 'UPDATE iot_device SET group_id = NULL, updated_at = ? WHERE group_id = ?',
  params: [at, groupId],
});

export const sqlAssignDevicesGroup = (
  ids: number[],
  groupId: number | null,
  at: string,
): SqlFragment => {
  if (ids.length === 0) return { sql: 'SELECT 1 WHERE 1 = 0', params: [] };
  const placeholders = ids.map(() => '?').join(',');
  return {
    sql: `UPDATE iot_device SET group_id = ?, updated_at = ? WHERE id IN (${placeholders})`,
    params: [groupId, at, ...ids],
  };
};
