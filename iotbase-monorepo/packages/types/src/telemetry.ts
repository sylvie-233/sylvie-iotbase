import type { DeviceStatus } from './enums.js';

/** 单条遥测数据点 */
export interface TelemetryPoint {
  ts: string;
  value: number | null;
  strValue?: string | null;
}

export interface TelemetrySeries {
  deviceId: string;
  identifier: string;
  name: string;
  dataType: string;
  unit: string | null;
  points: TelemetryPoint[];
}

/** 历史遥测导入的单行错误 */
export interface TelemetryImportError {
  /** CSV 原始行号（含表头） */
  row: number;
  message: string;
}

/** 历史遥测 CSV 导入结果 */
export interface TelemetryImportResult {
  /** 非空数据行总数 */
  total: number;
  imported: number;
  failed: number;
  /** 相同设备 + 属性 + 时间的重复行（后出现的覆盖先出现的） */
  duplicates: number;
  /** 涉及设备数 */
  devices: number;
  errors: TelemetryImportError[];
  startedAt: string;
  finishedAt: string;
}

export interface LatestTelemetryItem {
  identifier: string;
  name: string;
  dataType: string;
  unit: string | null;
  value: unknown;
  ts: string | null;
}

export type TelemetryAggregate = 'avg' | 'max' | 'min' | 'first' | 'last' | 'sum';

/** 同产品设备按属性聚合值排行 */
export interface TelemetryRankingItem {
  devicePk: number;
  deviceId: string;
  deviceName: string;
  status: DeviceStatus;
  value: number;
}

/** 设备事件历史（物模型 event 上报） */
export interface DeviceEventItem {
  /** 事件发生时间（ISO8601，UTC） */
  ts: string;
  eventId: string;
  /** 物模型事件名称，未定义时回退为标识符 */
  name: string;
  level: string;
  payload: Record<string, unknown> | null;
}
