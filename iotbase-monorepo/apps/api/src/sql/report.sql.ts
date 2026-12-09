import type { SqlFragment } from '@iotbase/db';

export const sqlReportDeviceStatus = (productId: number | null): SqlFragment => ({
  sql: `SELECT status, COUNT(*) AS total FROM iot_device ${
    productId ? 'WHERE product_id = ?' : ''
  } GROUP BY status`,
  params: productId ? [productId] : [],
});

export const sqlReportDeviceIds = (productId: number | null): SqlFragment => ({
  sql: `SELECT device_id FROM iot_device ${productId ? 'WHERE product_id = ?' : ''}`,
  params: productId ? [productId] : [],
});

function alarmRangeWhere(
  startTime: string,
  endTime: string,
  productKey: string | null,
): { sql: string; params: unknown[] } {
  const clauses = ['first_at >= ?', 'first_at <= ?'];
  const params: unknown[] = [startTime, endTime];
  if (productKey) {
    clauses.push('product_key = ?');
    params.push(productKey);
  }
  return { sql: clauses.join(' AND '), params };
}

export const sqlReportAlarmSummary = (
  startTime: string,
  endTime: string,
  productKey: string | null,
): SqlFragment => {
  const where = alarmRangeWhere(startTime, endTime, productKey);
  return {
    sql: `SELECT COUNT(*) AS total,
                 SUM(acknowledged_at IS NOT NULL) AS acknowledged,
                 SUM(cleared_at IS NOT NULL) AS cleared,
                 SUM(auto_cleared = 1) AS auto_cleared,
                 SUM(CASE WHEN acknowledged_at IS NOT NULL
                          AND TIMESTAMPDIFF(SECOND, first_at, acknowledged_at) <= 1800
                     THEN 1 ELSE 0 END) AS acknowledged_30m,
                 AVG(CASE WHEN acknowledged_at IS NOT NULL
                     THEN TIMESTAMPDIFF(SECOND, first_at, acknowledged_at) END) AS avg_ack_seconds,
                 AVG(CASE WHEN cleared_at IS NOT NULL
                     THEN TIMESTAMPDIFF(SECOND, first_at, cleared_at) END) AS avg_clear_seconds
          FROM iot_alarm_record WHERE ${where.sql}`,
    params: where.params,
  };
};

export const sqlReportAlarmLevels = (
  startTime: string,
  endTime: string,
  productKey: string | null,
): SqlFragment => {
  const where = alarmRangeWhere(startTime, endTime, productKey);
  return {
    sql: `SELECT level, COUNT(*) AS total FROM iot_alarm_record WHERE ${where.sql} GROUP BY level`,
    params: where.params,
  };
};

export const sqlReportAlarmDaily = (
  startTime: string,
  endTime: string,
  productKey: string | null,
): SqlFragment => {
  const where = alarmRangeWhere(startTime, endTime, productKey);
  return {
    sql: `SELECT DATE_FORMAT(first_at, '%Y-%m-%d') AS day, COUNT(*) AS total
          FROM iot_alarm_record WHERE ${where.sql}
          GROUP BY day ORDER BY day ASC`,
    params: where.params,
  };
};

export const sqlReportTopAlarmDevices = (
  startTime: string,
  endTime: string,
  productKey: string | null,
  limit: number,
): SqlFragment => {
  const where = alarmRangeWhere(startTime, endTime, productKey);
  return {
    sql: `SELECT device_pk, device_name, COUNT(*) AS total
          FROM iot_alarm_record WHERE ${where.sql}
          GROUP BY device_pk, device_name
          ORDER BY total DESC, device_pk ASC
          LIMIT ?`,
    params: [...where.params, limit],
  };
};
