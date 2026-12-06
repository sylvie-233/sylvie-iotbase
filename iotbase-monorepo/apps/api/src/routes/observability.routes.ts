import type { Context } from 'hono';
import { renderMetrics } from '@iotbase/observability';
import type { App } from '../app.js';
import { env } from '../config/env.js';
import { collectRuleQueueMetrics } from '../queues/rule.queue.js';
import { notifyChannelService } from '../services/notify-channel.service.js';
import { moduleLogger } from '../utils/logger.js';

const log = moduleLogger('observability');

function hasToken(c: Context, expected: string | undefined, header: string): boolean {
  if (!expected) return true;
  const authorization = c.req.header('authorization') ?? '';
  return authorization === `Bearer ${expected}` || c.req.header(header) === expected;
}

export function registerObservabilityRoutes(app: App): void {
  app.get('/api/metrics', async (c) => {
    if (!hasToken(c, env.observability.metricsToken, 'x-metrics-token')) {
      return c.text('forbidden', 403);
    }
    await collectRuleQueueMetrics();
    const { contentType, body } = await renderMetrics();
    return c.body(body, 200, { 'Content-Type': contentType });
  });

  // Grafana 统一告警回调：写入日志并转发到已配置的通知渠道
  app.post('/api/observability/alerts', async (c) => {
    if (!hasToken(c, env.observability.alertToken, 'x-alert-token')) {
      return c.text('forbidden', 403);
    }
    let payload: Record<string, unknown> | null = null;
    try {
      payload = (await c.req.json()) as Record<string, unknown>;
    } catch {
      payload = null;
    }
    if (!payload) return c.json({ code: 4000, message: '告警载荷不是合法 JSON', data: null }, 400);

    const alerts = Array.isArray(payload.alerts) ? payload.alerts : [];
    const firing = payload.status === 'firing';
    const title = typeof payload.title === 'string' ? payload.title : '可观测性告警';
    const message = typeof payload.message === 'string' ? payload.message : '';
    log.warn({ status: payload.status, title, alerts: alerts.length }, '收到可观测性告警');

    const lines = alerts
      .slice(0, 20)
      .map((item) => {
        if (!item || typeof item !== 'object') return '';
        const alert = item as Record<string, unknown>;
        const labels = (alert.labels ?? {}) as Record<string, unknown>;
        return `- ${String(alert.status ?? '')} ${String(labels.alertname ?? '')}：${String(
          alert.annotations && typeof alert.annotations === 'object'
            ? ((alert.annotations as Record<string, unknown>).summary ?? '')
            : '',
        )}`;
      })
      .filter(Boolean)
      .join('\n');

    try {
      await notifyChannelService.sendCustom({
        ruleName: '可观测性告警',
        title,
        content: `${message || title}${lines ? `\n${lines}` : ''}`,
        level: firing ? 'major' : 'info',
        detail: payload,
      });
    } catch (error) {
      log.warn({ err: error }, '可观测性告警转发通知渠道失败');
    }

    return c.json({ code: 200, message: 'ok', data: { received: alerts.length } }, 200);
  });
}
