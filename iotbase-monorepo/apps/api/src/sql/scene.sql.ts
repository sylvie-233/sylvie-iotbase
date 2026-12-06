import type { SqlFragment } from '@iotbase/db';

export interface SceneRow {
  id: number;
  name: string;
  description: string | null;
  background_data: string | null;
  thumbnail_data: string | null;
  background_name: string | null;
  drawing_data: unknown;
  group_name: string | null;
  floor_no: number;
  width: number;
  height: number;
  created_at: string;
  updated_at: string;
  device_count?: number;
}

export interface SceneFloorRow {
  id: number;
  name: string;
  floor_no: number;
  device_count: number;
}

export interface SceneReportedRow {
  device_pk: number;
  product_id: number;
  reported: unknown;
  updated_at: string | null;
}

export interface ScenePropertyRow {
  product_id: number;
  identifier: string;
  name: string;
  specs: unknown;
}

export interface SceneAlarmRow {
  id: number;
  device_pk: number;
  level: string;
  status: string;
  content: string;
  last_at: string;
}

export interface SceneDeviceRow {
  device_pk: number;
  device_id: string;
  device_name: string;
  status: string;
  last_seen_at: string | null;
  product_name: string;
  product_key: string;
  x: number;
  y: number;
  label: string | null;
  icon: string | null;
}

const SCENE_LIST_SELECT = `
  SELECT s.id, s.name, s.description, s.thumbnail_data, s.drawing_data,
         s.group_name, s.floor_no, s.width, s.height,
         s.created_at, s.updated_at,
         (SELECT COUNT(*) FROM iot_scene_device d WHERE d.scene_id = s.id) AS device_count
  FROM iot_scene s
`;

export const sqlSelectScenes = (limit = 200): SqlFragment => ({
  sql: `${SCENE_LIST_SELECT} ORDER BY s.updated_at DESC, s.id DESC LIMIT ?`,
  params: [limit],
});

export const sqlSelectSceneActiveAlarms = (sceneId: number, limit = 200): SqlFragment => ({
  sql: `SELECT a.id, a.device_pk, a.level, a.status, a.content, a.last_at
        FROM iot_alarm_record a
        WHERE a.status IN ('active', 'acknowledged')
          AND a.device_pk IN (SELECT d.device_pk FROM iot_scene_device d WHERE d.scene_id = ?)
        ORDER BY FIELD(a.level, 'critical', 'major', 'minor', 'info'), a.last_at DESC
        LIMIT ?`,
  params: [sceneId, limit],
});

export const sqlSelectSceneFloors = (groupName: string): SqlFragment => ({
  sql: `SELECT s.id, s.name, s.floor_no,
               (SELECT COUNT(*) FROM iot_scene_device d WHERE d.scene_id = s.id) AS device_count
        FROM iot_scene s
        WHERE s.group_name = ?
        ORDER BY s.floor_no ASC, s.id ASC`,
  params: [groupName],
});

export const sqlSelectSceneReported = (sceneId: number): SqlFragment => ({
  sql: `SELECT d.device_pk, dev.product_id, s.reported, s.updated_at
        FROM iot_scene_device d
        JOIN iot_device dev ON dev.id = d.device_pk
        LEFT JOIN iot_device_shadow s ON s.device_pk = d.device_pk
        WHERE d.scene_id = ?
        ORDER BY d.id ASC`,
  params: [sceneId],
});

export const sqlSelectPropertyMeta = (productIds: number[]): SqlFragment => ({
  sql: `SELECT product_id, identifier, name, specs
        FROM iot_thing_model
        WHERE kind = 'property' AND product_id IN (${productIds.map(() => '?').join(',')})
        ORDER BY id ASC`,
  params: productIds,
});

export const sqlSelectSceneById = (id: number): SqlFragment => ({
  sql: 'SELECT * FROM iot_scene WHERE id = ? LIMIT 1',
  params: [id],
});

export const sqlInsertScene = (input: {
  name: string;
  description: string | null;
  groupName: string | null;
  floorNo: number;
  backgroundData: string | null;
  thumbnailData: string | null;
  backgroundName: string | null;
  drawingData: string | null;
  width: number;
  height: number;
  createdBy: number | null;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO iot_scene
        (name, description, group_name, floor_no, background_data, thumbnail_data, background_name, drawing_data, width, height, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    input.name,
    input.description,
    input.groupName,
    input.floorNo,
    input.backgroundData,
    input.thumbnailData,
    input.backgroundName,
    input.drawingData,
    input.width,
    input.height,
    input.createdBy,
    input.at,
    input.at,
  ],
});

export const sqlUpdateScene = (input: {
  id: number;
  name: string;
  description: string | null;
  groupName: string | null;
  floorNo: number;
  backgroundData: string | null;
  thumbnailData: string | null;
  backgroundName: string | null;
  drawingData: string | null;
  width: number;
  height: number;
  at: string;
}): SqlFragment => ({
  sql: `UPDATE iot_scene SET
          name = ?, description = ?, group_name = ?, floor_no = ?,
          background_data = ?, thumbnail_data = ?,
          background_name = ?, drawing_data = ?, width = ?, height = ?, updated_at = ?
        WHERE id = ?`,
  params: [
    input.name,
    input.description,
    input.groupName,
    input.floorNo,
    input.backgroundData,
    input.thumbnailData,
    input.backgroundName,
    input.drawingData,
    input.width,
    input.height,
    input.at,
    input.id,
  ],
});

export const sqlDeleteScene = (id: number): SqlFragment => ({
  sql: 'DELETE FROM iot_scene WHERE id = ?',
  params: [id],
});

export const sqlDeleteSceneDevices = (sceneId: number): SqlFragment => ({
  sql: 'DELETE FROM iot_scene_device WHERE scene_id = ?',
  params: [sceneId],
});

export const sqlSelectSceneDevices = (sceneId: number): SqlFragment => ({
  sql: `SELECT d.device_pk, dev.device_id, dev.device_name, dev.status, dev.last_seen_at,
               p.name AS product_name, p.product_key,
               d.x, d.y, d.label, d.icon
        FROM iot_scene_device d
        JOIN iot_device dev ON dev.id = d.device_pk
        JOIN iot_product p ON p.id = dev.product_id
        WHERE d.scene_id = ?
        ORDER BY d.id ASC`,
  params: [sceneId],
});

export const sqlInsertSceneDevice = (input: {
  sceneId: number;
  devicePk: number;
  x: number;
  y: number;
  label: string | null;
  icon: string | null;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO iot_scene_device
        (scene_id, device_pk, x, y, label, icon, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    input.sceneId,
    input.devicePk,
    input.x,
    input.y,
    input.label,
    input.icon,
    input.at,
    input.at,
  ],
});

export const sqlSelectDeviceIdsExisting = (ids: number[]): SqlFragment => {
  if (ids.length === 0) return { sql: 'SELECT 1 WHERE 1 = 0', params: [] };
  const placeholders = ids.map(() => '?').join(',');
  return {
    sql: `SELECT id FROM iot_device WHERE id IN (${placeholders})`,
    params: [...ids],
  };
};

export interface SceneShareRow {
  id: number;
  scene_id: number;
  token: string;
  name: string | null;
  expires_at: string | null;
  created_at: string;
}

export function sqlSelectSceneShares(sceneId: number): SqlFragment {
  return {
    sql: `SELECT id, scene_id, token, name, expires_at, created_at
          FROM iot_scene_share WHERE scene_id = ? ORDER BY created_at DESC`,
    params: [sceneId],
  };
}

export function sqlInsertSceneShare(input: {
  sceneId: number;
  token: string;
  name: string | null;
  expiresAt: string | null;
  createdBy: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_scene_share (scene_id, token, name, expires_at, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`,
    params: [input.sceneId, input.token, input.name, input.expiresAt, input.createdBy, input.at],
  };
}

export function sqlDeleteSceneShare(sceneId: number, shareId: number): SqlFragment {
  return {
    sql: 'DELETE FROM iot_scene_share WHERE id = ? AND scene_id = ?',
    params: [shareId, sceneId],
  };
}

export function sqlSelectSceneShareByToken(token: string): SqlFragment {
  return {
    sql: `SELECT id, scene_id, token, name, expires_at, created_at
          FROM iot_scene_share WHERE token = ? LIMIT 1`,
    params: [token],
  };
}

export function sqlDeleteExpiredSceneShares(at: string): SqlFragment {
  return {
    sql: 'DELETE FROM iot_scene_share WHERE expires_at IS NOT NULL AND expires_at < ?',
    params: [at],
  };
}
