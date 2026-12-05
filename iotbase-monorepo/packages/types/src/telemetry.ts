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

export interface LatestTelemetryItem {
  identifier: string;
  name: string;
  dataType: string;
  unit: string | null;
  value: unknown;
  ts: string | null;
}

export type TelemetryAggregate = 'avg' | 'max' | 'min' | 'first' | 'last' | 'sum';
