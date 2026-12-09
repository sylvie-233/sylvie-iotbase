import type { SqlFragment } from '@iotbase/db';

export interface WebhookRow {
  id: number;
  name: string;
  url: string;
  secret_enc: string | null;
  events: unknown;
  enabled: number;
  description: string | null;
  last_status: number | null;
  last_error: string | null;
  last_delivered_at: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookDeliveryRow {
  id: number;
  webhook_id: number;
  delivery_id: string;
  event: string;
  status: string;
  http_status: number | null;
  attempts: number;
  duration_ms: number;
  request: unknown;
  response: string | null;
  error: string | null;
  created_at: string;
}

export const sqlSelectWebhooks = (): SqlFragment => ({
  sql: 'SELECT * FROM sys_webhook ORDER BY created_at DESC, id DESC',
  params: [],
});

export const sqlSelectWebhookById = (id: number): SqlFragment => ({
  sql: 'SELECT * FROM sys_webhook WHERE id = ?',
  params: [id],
});

export const sqlSelectEnabledWebhooks = (): SqlFragment => ({
  sql: 'SELECT * FROM sys_webhook WHERE enabled = 1 ORDER BY id ASC',
  params: [],
});

export const sqlInsertWebhook = (input: {
  name: string;
  url: string;
  secretEnc: string | null;
  events: string[];
  enabled: number;
  description: string | null;
  createdBy: number;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO sys_webhook
        (name, url, secret_enc, events, enabled, description, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    input.name,
    input.url,
    input.secretEnc,
    JSON.stringify(input.events),
    input.enabled,
    input.description,
    input.createdBy,
    input.at,
    input.at,
  ],
});

export const sqlUpdateWebhook = (input: {
  id: number;
  name: string;
  url: string;
  secretEnc?: string | null;
  events: string[];
  enabled: number;
  description: string | null;
  at: string;
}): SqlFragment => {
  const fields = [
    'name = ?',
    'url = ?',
    'events = ?',
    'enabled = ?',
    'description = ?',
    'updated_at = ?',
  ];
  const params: unknown[] = [
    input.name,
    input.url,
    JSON.stringify(input.events),
    input.enabled,
    input.description,
    input.at,
  ];
  if (input.secretEnc !== undefined) {
    fields.push('secret_enc = ?');
    params.push(input.secretEnc);
  }
  params.push(input.id);
  return {
    sql: `UPDATE sys_webhook SET ${fields.join(', ')} WHERE id = ?`,
    params,
  };
};

export const sqlDeleteWebhook = (id: number): SqlFragment => ({
  sql: 'DELETE FROM sys_webhook WHERE id = ?',
  params: [id],
});

export const sqlDeleteWebhookDeliveries = (webhookId: number): SqlFragment => ({
  sql: 'DELETE FROM sys_webhook_delivery WHERE webhook_id = ?',
  params: [webhookId],
});

export const sqlTouchWebhook = (input: {
  id: number;
  status: number | null;
  error: string | null;
  at: string;
}): SqlFragment => ({
  sql: 'UPDATE sys_webhook SET last_status = ?, last_error = ?, last_delivered_at = ? WHERE id = ?',
  params: [input.status, input.error, input.at, input.id],
});

export const sqlInsertWebhookDelivery = (input: {
  webhookId: number;
  deliveryId: string;
  event: string;
  status: 'success' | 'failed';
  httpStatus: number | null;
  attempts: number;
  durationMs: number;
  request: unknown;
  response: string | null;
  error: string | null;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO sys_webhook_delivery
        (webhook_id, delivery_id, event, status, http_status, attempts, duration_ms, request, response, error, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    input.webhookId,
    input.deliveryId,
    input.event,
    input.status,
    input.httpStatus,
    input.attempts,
    input.durationMs,
    input.request === null ? null : JSON.stringify(input.request),
    input.response,
    input.error,
    input.at,
  ],
});

export interface WebhookDeliveryQuery {
  webhookId?: number | null;
  event?: string | null;
  status?: string | null;
  page: number;
  pageSize: number;
}

function deliveryWhere(query: WebhookDeliveryQuery): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (query.webhookId) {
    clauses.push('webhook_id = ?');
    params.push(query.webhookId);
  }
  if (query.event) {
    clauses.push('event = ?');
    params.push(query.event);
  }
  if (query.status === 'success' || query.status === 'failed') {
    clauses.push('status = ?');
    params.push(query.status);
  }
  return { sql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export const sqlSelectWebhookDeliveries = (query: WebhookDeliveryQuery): SqlFragment => {
  const where = deliveryWhere(query);
  return {
    sql: `SELECT * FROM sys_webhook_delivery ${where.sql} ORDER BY id DESC LIMIT ?, ?`,
    params: [...where.params, (query.page - 1) * query.pageSize, query.pageSize],
  };
};

export const sqlCountWebhookDeliveries = (query: WebhookDeliveryQuery): SqlFragment => {
  const where = deliveryWhere(query);
  return {
    sql: `SELECT COUNT(*) AS total FROM sys_webhook_delivery ${where.sql}`,
    params: where.params,
  };
};
