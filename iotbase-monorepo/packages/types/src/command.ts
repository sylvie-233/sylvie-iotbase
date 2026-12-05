import type { CommandStatus } from './enums.js';

export const CommandType = {
  SERVICE: 'service',
  PROPERTY_SET: 'property_set',
} as const;
export type CommandType = (typeof CommandType)[keyof typeof CommandType];

export interface CommandLogItem {
  id: number;
  devicePk: number;
  deviceId: string;
  productKey: string;
  commandType: CommandType;
  identifier: string;
  requestId: string;
  payload: Record<string, unknown> | null;
  status: CommandStatus;
  result: unknown;
  error: string | null;
  sentAt: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface SendServiceCommandInput {
  serviceId: string;
  params?: Record<string, unknown>;
}

export interface SendPropertySetInput {
  params: Record<string, unknown>;
}
