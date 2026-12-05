import type { DashboardOverview, DeviceStatusCounts } from '@iotbase/types';
import { formatDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlCountDevicesByStatus,
  sqlCountProducts,
  sqlProductDeviceRanking,
} from '../sql/dashboard.sql.js';
import { alarmService } from './alarm.service.js';
import { metricsService } from './metrics.service.js';

class DashboardService {
  async overview(): Promise<DashboardOverview> {
    const rankingFragment = sqlProductDeviceRanking(5);
    const [
      deviceRows,
      productRow,
      alarmStats,
      recentAlarms,
      hourly,
      lastMinute,
      rankingRows,
    ] = await Promise.all([
      db.rows<{ status: string; total: number }>(sqlCountDevicesByStatus().sql),
      db.first<{ total: number }>(sqlCountProducts().sql),
      alarmService.stats(),
      alarmService.recent(5),
      metricsService.hourlySeries(24),
      metricsService.lastMinuteCount(),
      db.rows<{ product_id: number; name: string; device_count: number }>(
        rankingFragment.sql,
        rankingFragment.params,
      ),
    ]);

    const devices: DeviceStatusCounts = {
      total: 0,
      online: 0,
      offline: 0,
      inactive: 0,
      disabled: 0,
    };
    for (const row of deviceRows) {
      const count = Number(row.total) || 0;
      devices.total += count;
      if (row.status === 'online' || row.status === 'offline' || row.status === 'inactive' || row.status === 'disabled') {
        devices[row.status] = count;
      }
    }

    const today = await metricsService.todayMessages();

    return {
      devices,
      products: productRow?.total ?? 0,
      productRanking: rankingRows.map((row) => ({
        productId: row.product_id,
        name: row.name,
        deviceCount: Number(row.device_count) || 0,
      })),
      messages: {
        today,
        lastMinute,
        tps: Math.round((lastMinute / 60) * 10) / 10,
        hourly,
      },
      alarms: { ...alarmStats, recent: recentAlarms },
      updatedAt: formatDateTime(),
    };
  }
}

export const dashboardService = new DashboardService();
