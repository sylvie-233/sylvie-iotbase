/** 可订阅的平台事件 */
export const WEBHOOK_EVENTS = [
  'device.online',
  'device.offline',
  'device.event',
  'property.reported',
  'alarm.raised',
  'alarm.cleared',
  'command.reply',
  'ota.progress',
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export interface WebhookItem {
  id: number;
  name: string;
  url: string;
  /** 密钥只返回脱敏值 */
  secretMasked: string | null;
  events: WebhookEvent[];
  enabled: boolean;
  description: string | null;
  lastStatus: number | null;
  lastError: string | null;
  lastDeliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookInput {
  name: string;
  url: string;
  /** 新建时可填；编辑时留空或省略表示保留原密钥 */
  secret?: string;
  events: WebhookEvent[];
  enabled?: boolean;
  description?: string | null;
}

export interface WebhookDeliveryItem {
  id: number;
  webhookId: number;
  deliveryId: string;
  event: string;
  status: 'success' | 'failed';
  httpStatus: number | null;
  attempts: number;
  durationMs: number;
  request: Record<string, unknown> | null;
  response: string | null;
  error: string | null;
  createdAt: string;
}

export interface WebhookTestResult {
  ok: boolean;
  status: number | null;
  attempts: number;
  durationMs: number;
  message: string;
}
