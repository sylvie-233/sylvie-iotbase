import type { AlarmLevel } from './enums.js';
import type { DeviceStatusCounts } from './dashboard.js';

/** 报表中按天聚合的一行 */
export interface ReportDailyPoint {
  date: string;
  telemetry: number;
  events: number;
  messages: number;
  alarms: number;
}

export interface ReportTopAlarmDevice {
  devicePk: number;
  deviceName: string;
  total: number;
}

/** 运营报表：设备、消息、告警与告警处理时效 */
export interface OperationReport {
  range: {
    /** 北京时间 YYYY-MM-DD HH:mm:ss */
    startTime: string;
    endTime: string;
    days: number;
  };
  product: { id: number; name: string; productKey: string } | null;
  devices: DeviceStatusCounts;
  /** 区间内至少上报过一条遥测的设备数 */
  activeDevices: number;
  messages: {
    total: number;
    telemetry: number;
    events: number;
  };
  alarms: {
    /** 区间内新建的告警数（按 first_at） */
    total: number;
    acknowledged: number;
    cleared: number;
    autoCleared: number;
    /** 0-1，区间内新建告警在 30 分钟内被确认的比例 */
    ackRate30m: number;
    /** 平均确认耗时（分钟），没有确认记录时为 null */
    avgAckMinutes: number | null;
    /** 平均清除耗时（分钟），没有清除记录时为 null */
    avgClearMinutes: number | null;
    byLevel: Record<AlarmLevel, number>;
    topDevices: ReportTopAlarmDevice[];
  };
  daily: ReportDailyPoint[];
  generatedAt: string;
}
