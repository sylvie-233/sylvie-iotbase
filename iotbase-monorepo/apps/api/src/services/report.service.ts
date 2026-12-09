import type {
  AlarmLevel,
  DeviceStatusCounts,
  OperationReport,
  ReportDailyPoint,
  ReportTopAlarmDevice,
} from '@iotbase/types';
import { formatDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlReportAlarmDaily,
  sqlReportAlarmLevels,
  sqlReportAlarmSummary,
  sqlReportDeviceIds,
  sqlReportDeviceStatus,
  sqlReportTopAlarmDevices,
} from '../sql/report.sql.js';
import { queryActiveDeviceIds, queryDailyCounts } from '../tsdb/telemetry.js';
import { productService } from './product.service.js';

export interface ReportRangeInput {
  startTime: number;
  endTime: number;
  productId: number | null;
}

interface AlarmSummaryRow {
  total: number | string | null;
  acknowledged: number | string | null;
  cleared: number | string | null;
  auto_cleared: number | string | null;
  acknowledged_30m: number | string | null;
  avg_ack_seconds: number | string | null;
  avg_clear_seconds: number | string | null;
}

interface AlarmLevelRow {
  level: string;
  total: number | string;
}

interface AlarmDailyRow {
  day: string;
  total: number | string;
}

interface AlarmDeviceRow {
  device_pk: number | string;
  device_name: string;
  total: number | string;
}

const LEVELS: AlarmLevel[] = ['critical', 'major', 'minor', 'info'];

function numberOrZero(value: unknown): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function minutesOrNull(seconds: unknown): number | null {
  if (seconds === null || seconds === undefined) return null;
  const value = Number(seconds);
  if (!Number.isFinite(value)) return null;
  return Math.round((value / 60) * 10) / 10;
}

function enumerateDates(startTime: number, endTime: number): string[] {
  const endDate = formatDateTime(endTime).slice(0, 10);
  let cursor = new Date(`${formatDateTime(startTime).slice(0, 10)}T00:00:00+08:00`).getTime();
  const dates: string[] = [];
  // 北京时间没有夏令时，按 24h 递增即可
  for (let guard = 0; guard < 370; guard += 1) {
    const date = formatDateTime(cursor).slice(0, 10);
    dates.push(date);
    if (date >= endDate) break;
    cursor += 24 * 3600_000;
  }
  return dates;
}

class ReportService {
  async operation(input: ReportRangeInput): Promise<OperationReport> {
    const product = input.productId ? await productService.get(input.productId) : null;
    const productKey = product?.productKey ?? null;

    const alarmSummary = sqlReportAlarmSummary(
      formatDateTime(input.startTime),
      formatDateTime(input.endTime),
      productKey,
    );
    const alarmLevels = sqlReportAlarmLevels(
      formatDateTime(input.startTime),
      formatDateTime(input.endTime),
      productKey,
    );
    const alarmDaily = sqlReportAlarmDaily(
      formatDateTime(input.startTime),
      formatDateTime(input.endTime),
      productKey,
    );
    const topAlarms = sqlReportTopAlarmDevices(
      formatDateTime(input.startTime),
      formatDateTime(input.endTime),
      productKey,
      5,
    );

    const deviceStatusFragment = sqlReportDeviceStatus(input.productId);
    const deviceIdsFragment = sqlReportDeviceIds(input.productId);
    const [
      deviceRows,
      knownDeviceRows,
      summaryRow,
      levelRows,
      dailyAlarmRows,
      topRows,
      telemetryDaily,
      eventDaily,
      activeDeviceIds,
    ] = await Promise.all([
      db.rows<{ status: string; total: number }>(
        deviceStatusFragment.sql,
        deviceStatusFragment.params,
      ),
      db.rows<{ device_id: string }>(deviceIdsFragment.sql, deviceIdsFragment.params),
      db.first<AlarmSummaryRow>(alarmSummary.sql, alarmSummary.params),
      db.rows<AlarmLevelRow>(alarmLevels.sql, alarmLevels.params),
      db.rows<AlarmDailyRow>(alarmDaily.sql, alarmDaily.params),
      db.rows<AlarmDeviceRow>(topAlarms.sql, topAlarms.params),
      queryDailyCounts('telemetry', input.startTime, input.endTime, productKey),
      queryDailyCounts('device_event', input.startTime, input.endTime, productKey),
      queryActiveDeviceIds(input.startTime, input.endTime, productKey),
    ]);

    const devices: DeviceStatusCounts = {
      total: 0,
      online: 0,
      offline: 0,
      inactive: 0,
      disabled: 0,
    };
    for (const row of deviceRows) {
      const total = numberOrZero(row.total);
      devices.total += total;
      if (
        row.status === 'online' ||
        row.status === 'offline' ||
        row.status === 'inactive' ||
        row.status === 'disabled'
      ) {
        devices[row.status] = total;
      }
    }

    // TDengine 会保留已删除设备的历史标签，统计活跃设备时只保留当前仍存在的设备
    const knownDeviceIds = new Set(knownDeviceRows.map((row) => row.device_id));
    const activeDevices = activeDeviceIds.filter((deviceId) => knownDeviceIds.has(deviceId)).length;

    const dates = enumerateDates(input.startTime, input.endTime);
    const telemetryMap = new Map(telemetryDaily.map((item) => [item.date, item.total]));
    const eventMap = new Map(eventDaily.map((item) => [item.date, item.total]));
    const alarmMap = new Map(dailyAlarmRows.map((item) => [item.day, numberOrZero(item.total)]));
    const daily: ReportDailyPoint[] = dates.map((date) => {
      const telemetry = telemetryMap.get(date) ?? 0;
      const events = eventMap.get(date) ?? 0;
      return {
        date,
        telemetry,
        events,
        messages: telemetry + events,
        alarms: alarmMap.get(date) ?? 0,
      };
    });

    const totalAlarms = numberOrZero(summaryRow?.total);
    const acknowledged30m = numberOrZero(summaryRow?.acknowledged_30m);
    const byLevel = Object.fromEntries(LEVELS.map((level) => [level, 0])) as Record<
      AlarmLevel,
      number
    >;
    for (const row of levelRows) {
      if (LEVELS.includes(row.level as AlarmLevel)) {
        byLevel[row.level as AlarmLevel] = numberOrZero(row.total);
      }
    }
    const topDevices: ReportTopAlarmDevice[] = topRows.map((row) => ({
      devicePk: Number(row.device_pk),
      deviceName: row.device_name,
      total: numberOrZero(row.total),
    }));

    const telemetryTotal = daily.reduce((sum, item) => sum + item.telemetry, 0);
    const eventTotal = daily.reduce((sum, item) => sum + item.events, 0);

    return {
      range: {
        startTime: formatDateTime(input.startTime),
        endTime: formatDateTime(input.endTime),
        days: dates.length,
      },
      product: product
        ? { id: product.id, name: product.name, productKey: product.productKey }
        : null,
      devices,
      activeDevices,
      messages: {
        total: telemetryTotal + eventTotal,
        telemetry: telemetryTotal,
        events: eventTotal,
      },
      alarms: {
        total: totalAlarms,
        acknowledged: numberOrZero(summaryRow?.acknowledged),
        cleared: numberOrZero(summaryRow?.cleared),
        autoCleared: numberOrZero(summaryRow?.auto_cleared),
        ackRate30m: totalAlarms > 0 ? Math.min(1, acknowledged30m / totalAlarms) : 0,
        avgAckMinutes: minutesOrNull(summaryRow?.avg_ack_seconds),
        avgClearMinutes: minutesOrNull(summaryRow?.avg_clear_seconds),
        byLevel,
        topDevices,
      },
      daily,
      generatedAt: formatDateTime(),
    };
  }
}

export const reportService = new ReportService();
