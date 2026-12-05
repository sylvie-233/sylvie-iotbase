import type { SqlFragment } from '@iotbase/db';

export interface CommandLogRow {
  id: number;
  device_pk: number;
  device_id: string;
  product_key: string;
  command_type: string;
  identifier: string;
  request_id: string;
  payload: unknown;
  status: string;
  result: unknown;
  error: string | null;
  sent_at: string | null;
  replied_at: string | null;
  created_by: number | null;
  created_at: string;
}

export const sqlInsertCommand = (input: {
  devicePk: number;
  deviceId: string;
  productKey: string;
  commandType: string;
  identifier: string;
  requestId: string;
  payload: unknown;
  createdBy: number | null;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO iot_command_log
        (device_pk, device_id, product_key, command_type, identifier, request_id, payload, status, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
  params: [
    input.devicePk,
    input.deviceId,
    input.productKey,
    input.commandType,
    input.identifier,
    input.requestId,
    input.payload === null || input.payload === undefined
      ? null
      : JSON.stringify(input.payload),
    input.createdBy,
    input.at,
  ],
});

export const sqlSelectCommandById = (id: number): SqlFragment => ({
  sql: 'SELECT * FROM iot_command_log WHERE id = ? LIMIT 1',
  params: [id],
});

export const sqlSelectCommandByRequestId = (requestId: string): SqlFragment => ({
  sql: 'SELECT * FROM iot_command_log WHERE request_id = ? LIMIT 1',
  params: [requestId],
});

export const sqlUpdateCommandSent = (requestId: string, at: string): SqlFragment => ({
  sql: `UPDATE iot_command_log SET status = 'sent', sent_at = ? WHERE request_id = ? AND status = 'pending'`,
  params: [at, requestId],
});

export const sqlUpdateCommandResult = (
  requestId: string,
  status: 'success' | 'failed',
  result: unknown,
  error: string | null,
  at: string,
): SqlFragment => ({
  sql: `UPDATE iot_command_log
        SET status = ?, result = ?, error = ?, replied_at = ?
        WHERE request_id = ? AND status IN ('pending', 'sent')`,
  params: [
    status,
    result === null || result === undefined ? null : JSON.stringify(result),
    error,
    at,
    requestId,
  ],
});

export const sqlUpdateCommandTimeout = (requestId: string, at: string): SqlFragment => ({
  sql: `UPDATE iot_command_log SET status = 'timeout', error = '设备应答超时', replied_at = ?
        WHERE request_id = ? AND status IN ('pending', 'sent')`,
  params: [at, requestId],
});

/** 后台补偿：将长时间未应答的指令标记为超时（服务重启/定时任务） */
export const sqlExpireStaleCommands = (cutoff: string, at: string): SqlFragment => ({
  sql: `UPDATE iot_command_log
        SET status = 'timeout', error = '设备应答超时（后台补偿）', replied_at = ?
        WHERE status IN ('pending', 'sent') AND created_at < ?`,
  params: [at, cutoff],
});

function commandFilters(devicePk: number, status?: string): { where: string; params: unknown[] } {
  const clauses = ['device_pk = ?'];
  const params: unknown[] = [devicePk];
  if (status) {
    clauses.push('status = ?');
    params.push(status);
  }
  return { where: `WHERE ${clauses.join(' AND ')}`, params };
}

export const sqlSelectCommands = (
  devicePk: number,
  status: string | undefined,
  limit: number,
  offset: number,
): SqlFragment => {
  const { where, params } = commandFilters(devicePk, status);
  return {
    sql: `SELECT * FROM iot_command_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    params: [...params, limit, offset],
  };
};

export const sqlCountCommands = (devicePk: number, status: string | undefined): SqlFragment => {
  const { where, params } = commandFilters(devicePk, status);
  return { sql: `SELECT COUNT(*) AS total FROM iot_command_log ${where}`, params };
};
