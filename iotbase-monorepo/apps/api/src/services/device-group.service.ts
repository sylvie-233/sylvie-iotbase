import type { DeviceGroupItem } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlDeleteDeviceGroup,
  sqlDetachGroupDevices,
  sqlInsertDeviceGroup,
  sqlSelectDeviceGroupById,
  sqlSelectDeviceGroupByName,
  sqlSelectDeviceGroups,
  sqlUpdateDeviceGroup,
  type DeviceGroupRow,
} from '../sql/device-group.sql.js';
import { conflict, notFound } from '../utils/errors.js';

export interface DeviceGroupInput {
  name: string;
  description?: string | null;
}

function toItem(row: DeviceGroupRow): DeviceGroupItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    deviceCount: row.device_count ?? 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

class DeviceGroupService {
  async list(): Promise<DeviceGroupItem[]> {
    const fragment = sqlSelectDeviceGroups();
    const rows = await db.rows<DeviceGroupRow>(fragment.sql, fragment.params);
    return rows.map(toItem);
  }

  async get(id: number): Promise<DeviceGroupItem> {
    const fragment = sqlSelectDeviceGroupById(id);
    const row = await db.first<DeviceGroupRow>(fragment.sql, fragment.params);
    if (!row) throw notFound('设备分组不存在');
    return toItem(row);
  }

  async findByName(name: string): Promise<{ id: number; name: string } | null> {
    const fragment = sqlSelectDeviceGroupByName(name);
    const row = await db.first<{ id: number; name: string }>(fragment.sql, fragment.params);
    return row ?? null;
  }

  async create(input: DeviceGroupInput, operatorId: number): Promise<DeviceGroupItem> {
    const fragment = sqlInsertDeviceGroup(
      input.name.trim(),
      input.description ?? null,
      operatorId,
      nowDateTime(),
    );
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.get(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('分组名称已存在');
      }
      throw error;
    }
  }

  async update(id: number, input: DeviceGroupInput): Promise<DeviceGroupItem> {
    await this.get(id);
    const fragment = sqlUpdateDeviceGroup(
      id,
      input.name.trim(),
      input.description ?? null,
      nowDateTime(),
    );
    try {
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('分组名称已存在');
      }
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    const at = nowDateTime();
    await db.transaction(async (conn) => {
      const detach = sqlDetachGroupDevices(id, at);
      await conn.query(detach.sql, detach.params);
      const remove = sqlDeleteDeviceGroup(id);
      await conn.query(remove.sql, remove.params);
    });
  }
}

export const deviceGroupService = new DeviceGroupService();
