import type {
  DeviceStatus,
  SceneDetail,
  SceneDeviceItem,
  SceneDrawing,
  SceneInput,
  SceneLayoutDevice,
  SceneListItem,
} from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlDeleteScene,
  sqlDeleteSceneDevices,
  sqlInsertScene,
  sqlInsertSceneDevice,
  sqlSelectDeviceIdsExisting,
  sqlSelectSceneById,
  sqlSelectSceneDevices,
  sqlSelectScenes,
  sqlUpdateScene,
  type SceneDeviceRow,
  type SceneRow,
} from '../sql/scene.sql.js';
import { badRequest, notFound } from '../utils/errors.js';

function toListItem(row: SceneRow): SceneListItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    thumbnailData: row.thumbnail_data,
    width: row.width,
    height: row.height,
    deviceCount: Number(row.device_count ?? 0) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDeviceItem(row: SceneDeviceRow): SceneDeviceItem {
  return {
    devicePk: row.device_pk,
    deviceId: row.device_id,
    deviceName: row.device_name,
    productName: row.product_name,
    productKey: row.product_key,
    status: row.status as DeviceStatus,
    lastSeenAt: row.last_seen_at,
    x: Number(row.x),
    y: Number(row.y),
    label: row.label,
    icon: row.icon,
  };
}

class SceneService {
  async list(): Promise<SceneListItem[]> {
    const fragment = sqlSelectScenes(200);
    const rows = await db.rows<SceneRow>(fragment.sql, fragment.params);
    return rows.map(toListItem);
  }

  async get(id: number): Promise<SceneDetail> {
    const row = await db.first<SceneRow>(...toArgs(sqlSelectSceneById(id)));
    if (!row) throw notFound('场景不存在');
    const devicesFragment = sqlSelectSceneDevices(id);
    const devices = await db.rows<SceneDeviceRow>(devicesFragment.sql, devicesFragment.params);
    return {
      ...toListItem(row),
      deviceCount: devices.length,
      backgroundData: row.background_data,
      backgroundName: row.background_name,
      drawing: parseJson<SceneDrawing | null>(row.drawing_data, null),
      devices: devices.map(toDeviceItem),
    };
  }

  async create(input: SceneInput, operatorId: number): Promise<SceneDetail> {
    const name = (input.name ?? '').trim();
    if (!name) throw badRequest('场景名称不能为空');
    const at = nowDateTime();
    const fragment = sqlInsertScene({
      name: name.slice(0, 64),
      description: input.description ?? null,
      backgroundData: input.backgroundData ?? null,
      thumbnailData: input.thumbnailData ?? null,
      backgroundName: input.backgroundName ?? null,
      drawingData: input.drawing ? JSON.stringify(input.drawing) : null,
      width: input.width ?? 1600,
      height: input.height ?? 1000,
      createdBy: operatorId,
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    return this.get(result.insertId);
  }

  async update(id: number, input: SceneInput): Promise<SceneDetail> {
    const row = await db.first<SceneRow>(...toArgs(sqlSelectSceneById(id)));
    if (!row) throw notFound('场景不存在');
    const name = (input.name ?? row.name).trim();
    if (!name) throw badRequest('场景名称不能为空');
    const fragment = sqlUpdateScene({
      id,
      name: name.slice(0, 64),
      description: input.description !== undefined ? input.description : row.description,
      backgroundData:
        input.backgroundData !== undefined ? input.backgroundData : row.background_data,
      thumbnailData:
        input.thumbnailData !== undefined ? input.thumbnailData : row.thumbnail_data,
      backgroundName:
        input.backgroundName !== undefined ? input.backgroundName : row.background_name,
      drawingData:
        input.drawing !== undefined
          ? input.drawing
            ? JSON.stringify(input.drawing)
            : null
          : row.drawing_data
            ? JSON.stringify(row.drawing_data)
            : null,
      width: input.width ?? row.width,
      height: input.height ?? row.height,
      at: nowDateTime(),
    });
    await db.execute(fragment.sql, fragment.params);
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    const row = await db.first<SceneRow>(...toArgs(sqlSelectSceneById(id)));
    if (!row) throw notFound('场景不存在');
    await db.transaction(async (conn) => {
      const detach = sqlDeleteSceneDevices(id);
      await conn.query(detach.sql, detach.params);
      const remove = sqlDeleteScene(id);
      await conn.query(remove.sql, remove.params);
    });
  }

  /** 全量替换场景设备布局 */
  async saveLayout(id: number, devices: SceneLayoutDevice[]): Promise<SceneDetail> {
    const row = await db.first<SceneRow>(...toArgs(sqlSelectSceneById(id)));
    if (!row) throw notFound('场景不存在');
    const unique = new Map<number, SceneLayoutDevice>();
    for (const device of devices) {
      if (
        !Number.isFinite(device.x) ||
        !Number.isFinite(device.y) ||
        device.x < 0 ||
        device.x > 100 ||
        device.y < 0 ||
        device.y > 100
      ) {
        throw badRequest('设备坐标必须在 0-100 之间');
      }
      unique.set(device.devicePk, device);
    }
    const ids = [...unique.keys()];
    if (ids.length > 0) {
      const check = sqlSelectDeviceIdsExisting(ids);
      const existing = await db.rows<{ id: number }>(check.sql, check.params);
      if (existing.length !== ids.length) throw badRequest('包含不存在的设备');
    }

    const at = nowDateTime();
    await db.transaction(async (conn) => {
      const clear = sqlDeleteSceneDevices(id);
      await conn.query(clear.sql, clear.params);
      for (const device of unique.values()) {
        const fragment = sqlInsertSceneDevice({
          sceneId: id,
          devicePk: device.devicePk,
          x: Math.round(device.x * 100) / 100,
          y: Math.round(device.y * 100) / 100,
          label: device.label ?? null,
          icon: device.icon ?? null,
          at,
        });
        await conn.query(fragment.sql, fragment.params);
      }
      const touch = sqlUpdateScene({
        id,
        name: row.name,
        description: row.description,
        backgroundData: row.background_data,
        thumbnailData: row.thumbnail_data,
        backgroundName: row.background_name,
        drawingData:
          row.drawing_data !== null && row.drawing_data !== undefined
            ? JSON.stringify(row.drawing_data)
            : null,
        width: row.width,
        height: row.height,
        at,
      });
      await conn.query(touch.sql, touch.params);
    });
    return this.get(id);
  }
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

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

export const sceneService = new SceneService();
