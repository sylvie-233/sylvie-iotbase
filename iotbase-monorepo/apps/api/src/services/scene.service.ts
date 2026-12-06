import { randomBytes } from 'node:crypto';
import type {
  DeviceStatus,
  PublicSceneLive,
  PublicScenePayload,
  SceneAlarmItem,
  SceneDetail,
  SceneShareItem,
  SceneTelemetryItem,
  SceneDeviceItem,
  SceneDrawing,
  SceneFloorItem,
  SceneInput,
  SceneLayoutDevice,
  SceneListItem,
} from '@iotbase/types';
import { formatDateTime, nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlDeleteScene,
  sqlDeleteSceneDevices,
  sqlDeleteSceneShare,
  sqlInsertScene,
  sqlInsertSceneShare,
  sqlInsertSceneDevice,
  sqlSelectDeviceIdsExisting,
  sqlSelectPropertyMeta,
  sqlSelectSceneActiveAlarms,
  sqlSelectSceneById,
  sqlSelectSceneFloors,
  sqlSelectSceneReported,
  sqlSelectSceneDevices,
  sqlSelectSceneShareByToken,
  sqlSelectSceneShares,
  sqlSelectScenes,
  sqlUpdateScene,
  type SceneAlarmRow,
  type SceneDeviceRow,
  type SceneFloorRow,
  type ScenePropertyRow,
  type SceneReportedRow,
  type SceneRow,
  type SceneShareRow,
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
    drawing: normalizeDrawing(row.drawing_data),
    groupName: row.group_name,
    floorNo: row.floor_no,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toFloorItem(row: SceneFloorRow): SceneFloorItem {
  return {
    id: row.id,
    name: row.name,
    floorNo: row.floor_no,
    deviceCount: Number(row.device_count ?? 0) || 0,
  };
}

function toShareItem(row: SceneShareRow): SceneShareItem {
  return {
    id: row.id,
    sceneId: row.scene_id,
    token: row.token,
    name: row.name,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function normalizeGroupName(value: string | null | undefined): string | null {
  const name = (value ?? '').trim();
  return name ? name.slice(0, 64) : null;
}

function normalizeFloorNo(value: number | undefined, fallback = 1): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(999, Math.max(1, Math.round(value as number)));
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

/** 保留已有绘制数据时统一归一化后再序列化，顺带修复历史二次编码数据 */
function drawingJson(raw: unknown): string | null {
  const normalized = normalizeDrawing(raw);
  return normalized ? JSON.stringify(normalized) : null;
}

/** 兼容历史数据中可能出现的二次编码，并保证 walls/rooms 始终是数组 */
function normalizeDrawing(raw: unknown): SceneDrawing | null {
  let value = raw;
  for (let attempt = 0; attempt < 2 && typeof value === 'string'; attempt += 1) {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const candidate = value as Partial<SceneDrawing>;
  return {
    walls: Array.isArray(candidate.walls) ? candidate.walls : [],
    rooms: Array.isArray(candidate.rooms) ? candidate.rooms : [],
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
    const floors = row.group_name
      ? (await db.rows<SceneFloorRow>(...toArgs(sqlSelectSceneFloors(row.group_name)))).map(
          toFloorItem,
        )
      : [
          {
            id: row.id,
            name: row.name,
            floorNo: row.floor_no,
            deviceCount: devices.length,
          },
        ];
    return {
      ...toListItem(row),
      deviceCount: devices.length,
      backgroundData: row.background_data,
      backgroundName: row.background_name,
      devices: devices.map(toDeviceItem),
      floors,
    };
  }

  /** 场景内设备的未清除告警（按级别、时间排序） */
  async listActiveAlarms(id: number): Promise<SceneAlarmItem[]> {
    const row = await db.first<SceneRow>(...toArgs(sqlSelectSceneById(id)));
    if (!row) throw notFound('场景不存在');
    const fragment = sqlSelectSceneActiveAlarms(id);
    const rows = await db.rows<SceneAlarmRow>(fragment.sql, fragment.params);
    return rows.map((item) => ({
      id: item.id,
      devicePk: item.device_pk,
      level: item.level as SceneAlarmItem['level'],
      status: item.status as SceneAlarmItem['status'],
      content: item.content,
      lastAt: item.last_at,
    }));
  }

  /** 场景内设备的最新属性值（影子 reported + 物模型名称/单位） */
  async listTelemetry(id: number): Promise<SceneTelemetryItem[]> {
    const row = await db.first<SceneRow>(...toArgs(sqlSelectSceneById(id)));
    if (!row) throw notFound('场景不存在');
    const fragment = sqlSelectSceneReported(id);
    const rows = await db.rows<SceneReportedRow>(fragment.sql, fragment.params);
    const productIds = [...new Set(rows.map((item) => Number(item.product_id)))].filter((value) =>
      Number.isFinite(value),
    );
    const properties =
      productIds.length > 0
        ? (() => {
            const meta = sqlSelectPropertyMeta(productIds);
            return db.rows<ScenePropertyRow>(meta.sql, meta.params);
          })()
        : Promise.resolve([] as ScenePropertyRow[]);
    const propertyRows = await properties;
    const metaMap = new Map<string, { name: string; unit: string | null }>();
    for (const property of propertyRows) {
      const specs = parseJson<{ unit?: string }>(property.specs, {});
      metaMap.set(`${property.product_id}:${property.identifier}`, {
        name: property.name,
        unit: specs.unit ?? null,
      });
    }
    return rows.map((item) => {
      const reported = parseJson<Record<string, unknown>>(item.reported, {});
      const values = Object.entries(reported)
        .map(([identifier, value]) => {
          const meta = metaMap.get(`${item.product_id}:${identifier}`);
          if (!meta) return null;
          return { identifier, name: meta.name, unit: meta.unit, value };
        })
        .filter((value): value is NonNullable<typeof value> => value !== null)
        .slice(0, 8);
      return {
        devicePk: item.device_pk,
        updatedAt: item.updated_at ?? null,
        values,
      };
    });
  }

  async listShares(sceneId: number): Promise<SceneShareItem[]> {
    await this.get(sceneId);
    const rows = await db.rows<SceneShareRow>(...toArgs(sqlSelectSceneShares(sceneId)));
    return rows.map(toShareItem);
  }

  async createShare(
    sceneId: number,
    input: { name?: string | null; expiresInHours?: number | null },
    operatorId: number,
  ): Promise<SceneShareItem> {
    await this.get(sceneId);
    const hours = Number(input.expiresInHours ?? 0);
    const expiresAt =
      Number.isFinite(hours) && hours > 0
        ? formatDateTime(new Date(Date.now() + Math.min(24 * 365, hours) * 3600_000))
        : null;
    const token = randomBytes(24).toString('base64url');
    const name = (input.name ?? '').trim().slice(0, 64) || null;
    const at = nowDateTime();
    const fragment = sqlInsertSceneShare({
      sceneId,
      token,
      name,
      expiresAt,
      createdBy: operatorId,
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    const rows = await db.rows<SceneShareRow>(
      'SELECT id, scene_id, token, name, expires_at, created_at FROM iot_scene_share WHERE id = ? LIMIT 1',
      [result.insertId],
    );
    const row = rows[0];
    if (!row) throw notFound('分享链接不存在');
    return toShareItem(row);
  }

  async removeShare(sceneId: number, shareId: number): Promise<void> {
    const fragment = sqlDeleteSceneShare(sceneId, shareId);
    const result = await db.execute(fragment.sql, fragment.params);
    if (result.affectedRows === 0) throw notFound('分享链接不存在');
  }

  private async getShareByToken(token: string): Promise<SceneShareRow> {
    const row = await db.first<SceneShareRow>(...toArgs(sqlSelectSceneShareByToken(token)));
    if (!row) throw notFound('分享链接不存在');
    if (row.expires_at && row.expires_at < nowDateTime()) {
      throw notFound('分享链接已过期');
    }
    return row;
  }

  async getPublicScene(token: string): Promise<PublicScenePayload> {
    const share = await this.getShareByToken(token);
    const scene = await this.get(share.scene_id);
    return {
      share: {
        name: share.name,
        expiresAt: share.expires_at,
        createdAt: share.created_at,
      },
      scene,
    };
  }

  async getPublicSceneLive(token: string): Promise<PublicSceneLive> {
    const share = await this.getShareByToken(token);
    const [alarms, telemetry, rows] = await Promise.all([
      this.listActiveAlarms(share.scene_id),
      this.listTelemetry(share.scene_id),
      db.rows<SceneDeviceRow>(...toArgs(sqlSelectSceneDevices(share.scene_id))),
    ]);
    return {
      alarms,
      telemetry,
      devices: rows.map((row) => ({
        devicePk: row.device_pk,
        status: row.status as DeviceStatus,
        lastSeenAt: row.last_seen_at,
      })),
    };
  }

  async create(input: SceneInput, operatorId: number): Promise<SceneDetail> {
    const name = (input.name ?? '').trim();
    if (!name) throw badRequest('场景名称不能为空');
    const at = nowDateTime();
    const fragment = sqlInsertScene({
      name: name.slice(0, 64),
      description: input.description ?? null,
      groupName: normalizeGroupName(input.groupName),
      floorNo: normalizeFloorNo(input.floorNo),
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
      groupName:
        input.groupName !== undefined ? normalizeGroupName(input.groupName) : row.group_name,
      floorNo:
        input.floorNo !== undefined ? normalizeFloorNo(input.floorNo, row.floor_no) : row.floor_no,
      backgroundData:
        input.backgroundData !== undefined ? input.backgroundData : row.background_data,
      thumbnailData: input.thumbnailData !== undefined ? input.thumbnailData : row.thumbnail_data,
      backgroundName:
        input.backgroundName !== undefined ? input.backgroundName : row.background_name,
      drawingData:
        input.drawing !== undefined
          ? input.drawing
            ? JSON.stringify(input.drawing)
            : null
          : drawingJson(row.drawing_data),
      width: input.width ?? row.width,
      height: input.height ?? row.height,
      at: nowDateTime(),
    });
    await db.execute(fragment.sql, fragment.params);
    return this.get(id);
  }

  /** 复制场景（含平面图、绘制数据与设备位置） */
  async duplicate(id: number, operatorId: number): Promise<SceneDetail> {
    const source = await this.get(id);
    const at = nowDateTime();
    const fragment = sqlInsertScene({
      name: `${source.name} 副本`.slice(0, 64),
      description: source.description,
      groupName: null,
      floorNo: 1,
      backgroundData: source.backgroundData,
      thumbnailData: source.thumbnailData,
      backgroundName: source.backgroundName,
      drawingData: source.drawing ? JSON.stringify(source.drawing) : null,
      width: source.width,
      height: source.height,
      createdBy: operatorId,
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    const newId = result.insertId;
    if (source.devices.length > 0) {
      await db.transaction(async (conn) => {
        for (const device of source.devices) {
          const insert = sqlInsertSceneDevice({
            sceneId: newId,
            devicePk: device.devicePk,
            x: device.x,
            y: device.y,
            label: device.label,
            icon: device.icon,
            at,
          });
          await conn.query(insert.sql, insert.params);
        }
      });
    }
    return this.get(newId);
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
        groupName: row.group_name,
        floorNo: row.floor_no,
        backgroundData: row.background_data,
        thumbnailData: row.thumbnail_data,
        backgroundName: row.background_name,
        drawingData: drawingJson(row.drawing_data),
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
