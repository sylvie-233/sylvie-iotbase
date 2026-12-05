import type { AlarmRecordItem, AlarmStats } from './alarm.js';

export interface DeviceStatusCounts {
  total: number;
  online: number;
  offline: number;
  inactive: number;
  disabled: number;
}

export interface ProductRankingItem {
  productId: number;
  name: string;
  deviceCount: number;
}

export interface DashboardOverview {
  devices: DeviceStatusCounts;
  products: number;
  /** 按设备数排序的产品 Top 5 */
  productRanking: ProductRankingItem[];
  messages: {
    today: number;
    /** 最近一分钟消息数 */
    lastMinute: number;
    /** 估算 TPS = lastMinute / 60 */
    tps: number;
    hourly: Array<{ time: string; count: number }>;
  };
  alarms: AlarmStats & { recent: AlarmRecordItem[] };
  updatedAt: string;
}
