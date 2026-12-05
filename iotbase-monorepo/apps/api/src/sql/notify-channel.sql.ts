import type { SqlFragment } from '@iotbase/db';

export interface NotifyChannelRow {
  id: number;
  name: string;
  channel_type: string;
  webhook_url: string;
  enabled: number;
  created_at: string;
  updated_at: string;
}

export const sqlSelectNotifyChannels = (): SqlFragment => ({
  sql: 'SELECT * FROM sys_notify_channel ORDER BY id ASC',
  params: [],
});

export const sqlSelectEnabledNotifyChannels = (): SqlFragment => ({
  sql: 'SELECT * FROM sys_notify_channel WHERE enabled = 1 ORDER BY id ASC',
  params: [],
});

export const sqlSelectNotifyChannelById = (id: number): SqlFragment => ({
  sql: 'SELECT * FROM sys_notify_channel WHERE id = ? LIMIT 1',
  params: [id],
});

export const sqlInsertNotifyChannel = (input: {
  name: string;
  channelType: string;
  webhookUrl: string;
  enabled: number;
  createdBy: number | null;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO sys_notify_channel
        (name, channel_type, webhook_url, enabled, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
  params: [
    input.name,
    input.channelType,
    input.webhookUrl,
    input.enabled,
    input.createdBy,
    input.at,
    input.at,
  ],
});

export const sqlUpdateNotifyChannel = (
  id: number,
  input: { name: string; channelType: string; webhookUrl: string; enabled: number },
  at: string,
): SqlFragment => ({
  sql: `UPDATE sys_notify_channel
        SET name = ?, channel_type = ?, webhook_url = ?, enabled = ?, updated_at = ?
        WHERE id = ?`,
  params: [input.name, input.channelType, input.webhookUrl, input.enabled, at, id],
});

export const sqlDeleteNotifyChannel = (id: number): SqlFragment => ({
  sql: 'DELETE FROM sys_notify_channel WHERE id = ?',
  params: [id],
});
