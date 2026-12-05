import type { SqlFragment } from '@iotbase/db';

export const sqlCountDevicesByStatus = (): SqlFragment => ({
  sql: 'SELECT status, COUNT(*) AS total FROM iot_device GROUP BY status',
  params: [],
});

export const sqlCountProducts = (): SqlFragment => ({
  sql: 'SELECT COUNT(*) AS total FROM iot_product',
  params: [],
});
