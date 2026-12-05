import type { SqlFragment } from '@iotbase/db';

export const sqlCountDevicesByStatus = (): SqlFragment => ({
  sql: 'SELECT status, COUNT(*) AS total FROM iot_device GROUP BY status',
  params: [],
});

export const sqlCountProducts = (): SqlFragment => ({
  sql: 'SELECT COUNT(*) AS total FROM iot_product',
  params: [],
});

/** 产品设备数排行（含 0 台设备的产品） */
export const sqlProductDeviceRanking = (limit: number): SqlFragment => ({
  sql: `SELECT p.id AS product_id, p.name, COUNT(d.id) AS device_count
        FROM iot_product p
        LEFT JOIN iot_device d ON d.product_id = p.id
        GROUP BY p.id, p.name
        ORDER BY device_count DESC, p.id ASC
        LIMIT ?`,
  params: [limit],
});
