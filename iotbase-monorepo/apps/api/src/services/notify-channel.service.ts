import type { NotifyChannelInput, NotifyChannelItem, NotifyChannelType } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlDeleteNotifyChannel,
  sqlInsertNotifyChannel,
  sqlSelectEnabledNotifyChannels,
  sqlSelectNotifyChannelById,
  sqlSelectNotifyChannels,
  sqlUpdateNotifyChannel,
  type NotifyChannelRow,
} from '../sql/notify-channel.sql.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import { configService } from './config.service.js';

const log = moduleLogger('notify');

const LEVEL_LABEL: Record<string, string> = {
  critical: '紧急',
  major: '重要',
  minor: '一般',
  info: '提示',
};

export interface AlarmNotification {
  alarmId: number;
  ruleId: number;
  ruleName: string;
  ruleType: string;
  level: string;
  content: string;
  value: number | null;
  detail: unknown;
  occurredAt: string;
  device: { id: number; deviceId: string; name: string; productKey: string };
}

interface NotifyTarget {
  type: NotifyChannelType;
  url: string;
  label: string;
}

function toItem(row: NotifyChannelRow): NotifyChannelItem {
  return {
    id: row.id,
    name: row.name,
    channelType: row.channel_type as NotifyChannelType,
    webhookUrl: row.webhook_url,
    enabled: row.enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function assertWebhookUrl(url: string): void {
  if (!/^https?:\/\/\S+$/i.test(url)) {
    throw badRequest('Webhook 地址必须是合法的 http(s) URL');
  }
}

function notificationText(alarm: AlarmNotification): string {
  return [
    `【IoTBase 告警】${LEVEL_LABEL[alarm.level] ?? alarm.level}`,
    `规则：${alarm.ruleName}`,
    `设备：${alarm.device.name}（${alarm.device.deviceId}）`,
    `内容：${alarm.content}`,
    `时间：${alarm.occurredAt}`,
  ].join('\n');
}

function buildPayload(type: NotifyChannelType, alarm: AlarmNotification): unknown {
  const text = notificationText(alarm);
  switch (type) {
    case 'wecom':
      return { msgtype: 'markdown', markdown: { content: text } };
    case 'dingtalk':
      return { msgtype: 'markdown', markdown: { title: 'IoTBase 告警', text } };
    case 'feishu':
      return { msg_type: 'text', content: { text } };
    default:
      return {
        event: 'alarm.raised',
        occurredAt: alarm.occurredAt,
        alarm: {
          id: alarm.alarmId,
          ruleId: alarm.ruleId,
          ruleName: alarm.ruleName,
          ruleType: alarm.ruleType,
          level: alarm.level,
          content: alarm.content,
          value: alarm.value,
          detail: alarm.detail,
          device: alarm.device,
        },
      };
  }
}

function sampleAlarm(): AlarmNotification {
  return {
    alarmId: 0,
    ruleId: 0,
    ruleName: '通知渠道测试',
    ruleType: 'threshold',
    level: 'info',
    content: '通知渠道测试：这是一条来自 IoTBase 的测试告警',
    value: null,
    detail: { test: true },
    occurredAt: nowDateTime(),
    device: { id: 0, deviceId: 'test-device', name: '测试设备', productKey: 'TEST' },
  };
}

class NotifyChannelService {
  async list(): Promise<NotifyChannelItem[]> {
    const fragment = sqlSelectNotifyChannels();
    const rows = await db.rows<NotifyChannelRow>(fragment.sql, fragment.params);
    return rows.map(toItem);
  }

  async get(id: number): Promise<NotifyChannelItem> {
    const fragment = sqlSelectNotifyChannelById(id);
    const row = await db.first<NotifyChannelRow>(fragment.sql, fragment.params);
    if (!row) throw notFound('通知渠道不存在');
    return toItem(row);
  }

  async create(input: NotifyChannelInput, operatorId: number): Promise<NotifyChannelItem> {
    const url = input.webhookUrl.trim();
    assertWebhookUrl(url);
    const fragment = sqlInsertNotifyChannel({
      name: input.name.trim(),
      channelType: input.channelType,
      webhookUrl: url,
      enabled: input.enabled === false ? 0 : 1,
      createdBy: operatorId,
      at: nowDateTime(),
    });
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.get(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('通知渠道名称已存在');
      }
      throw error;
    }
  }

  async update(id: number, input: NotifyChannelInput): Promise<NotifyChannelItem> {
    await this.get(id);
    const url = input.webhookUrl.trim();
    assertWebhookUrl(url);
    const fragment = sqlUpdateNotifyChannel(
      id,
      {
        name: input.name.trim(),
        channelType: input.channelType,
        webhookUrl: url,
        enabled: input.enabled === false ? 0 : 1,
      },
      nowDateTime(),
    );
    try {
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('通知渠道名称已存在');
      }
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    const fragment = sqlDeleteNotifyChannel(id);
    await db.execute(fragment.sql, fragment.params);
  }

  /** 规则动作触发的自定义通知（不依赖告警记录） */
  async sendCustom(input: {
    ruleName: string;
    title?: string;
    content: string;
    level: string;
    device?: { id: number; deviceId: string; name: string; productKey: string };
    detail?: unknown;
  }): Promise<void> {
    await this.notifyAlarm({
      alarmId: 0,
      ruleId: 0,
      ruleName: input.title ?? input.ruleName,
      ruleType: 'rule',
      level: input.level,
      content: input.content,
      value: null,
      detail: input.detail ?? null,
      occurredAt: nowDateTime(),
      device: input.device ?? {
        id: 0,
        deviceId: '-',
        name: '规则引擎',
        productKey: '-',
      },
    });
  }

  /** 发送一条测试消息，返回实际 HTTP 结果供界面展示 */
  async test(id: number): Promise<{ ok: boolean; status: number; message: string }> {
    const channel = await this.get(id);
    try {
      const status = await this.deliver(
        {
          type: channel.channelType,
          url: channel.webhookUrl,
          label: channel.name,
        },
        buildPayload(channel.channelType, sampleAlarm()),
      );
      return { ok: true, status, message: '测试消息已发送' };
    } catch (error) {
      return {
        ok: false,
        status: 0,
        message: error instanceof Error ? error.message : '发送失败',
      };
    }
  }

  /**
   * 新告警落库后调用：向所有启用的通知渠道发送消息。
   * 同时兼容系统配置中的 alarm.webhook_url（作为通用 Webhook）。
   */
  async notifyAlarm(alarm: AlarmNotification): Promise<void> {
    const targets: NotifyTarget[] = [];
    try {
      const fragment = sqlSelectEnabledNotifyChannels();
      const rows = await db.rows<NotifyChannelRow>(fragment.sql, fragment.params);
      for (const row of rows) {
        targets.push({
          type: row.channel_type as NotifyChannelType,
          url: row.webhook_url,
          label: row.name,
        });
      }
    } catch (error) {
      log.warn({ err: error }, '读取通知渠道失败');
    }

    try {
      const legacy = String(await configService.getValue<string>('alarm.webhook_url', '')).trim();
      if (legacy && /^https?:\/\//i.test(legacy) && !targets.some((item) => item.url === legacy)) {
        targets.push({ type: 'generic', url: legacy, label: '系统配置 Webhook' });
      }
    } catch {
      // 配置读取失败不影响其他渠道
    }

    if (targets.length === 0) return;
    const results = await Promise.allSettled(
      targets.map((target) => this.deliver(target, buildPayload(target.type, alarm))),
    );
    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        log.warn(
          { err: result.reason, channel: targets[index]?.label },
          '告警通知发送失败',
        );
      }
    });
  }

  private async deliver(target: NotifyTarget, payload: unknown): Promise<number> {
    const response = await fetch(target.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    // 企业微信 / 钉钉 / 飞书在业务失败时仍返回 200，需要检查 errcode/code
    const text = await response.text();
    if (text) {
      try {
        const body = JSON.parse(text) as { errcode?: number; code?: number };
        if (typeof body.errcode === 'number' && body.errcode !== 0) {
          throw new Error(`渠道返回 errcode=${body.errcode}`);
        }
        if (typeof body.code === 'number' && body.code !== 0) {
          throw new Error(`渠道返回 code=${body.code}`);
        }
      } catch (error) {
        if (error instanceof SyntaxError) {
          // 非 JSON 响应视为成功（通用 Webhook 可能返回纯文本）
        } else {
          throw error;
        }
      }
    }
    return response.status;
  }
}

export const notifyChannelService = new NotifyChannelService();
