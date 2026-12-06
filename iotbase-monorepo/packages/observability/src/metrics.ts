import { Counter, Gauge, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

export const metricsRegistry = new Registry();
collectDefaultMetrics({ register: metricsRegistry, prefix: 'iotbase_node_' });

const httpRequests = new Counter({
  name: 'iotbase_http_requests_total',
  help: 'HTTP 请求总数',
  labelNames: ['method', 'route', 'status'],
  registers: [metricsRegistry],
});

const httpDuration = new Histogram({
  name: 'iotbase_http_request_duration_seconds',
  help: 'HTTP 请求耗时（秒）',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  registers: [metricsRegistry],
});

const mqttMessages = new Counter({
  name: 'iotbase_mqtt_messages_total',
  help: '接收的 MQTT 消息数（按类型）',
  labelNames: ['kind'],
  registers: [metricsRegistry],
});

const mqttDropped = new Counter({
  name: 'iotbase_mqtt_messages_dropped_total',
  help: '被丢弃的 MQTT 消息数（限流 / 非法）',
  labelNames: ['reason'],
  registers: [metricsRegistry],
});

const rateLimited = new Counter({
  name: 'iotbase_rate_limited_total',
  help: '限流 / 熔断触发次数',
  labelNames: ['scope'],
  registers: [metricsRegistry],
});

const ruleEvaluations = new Counter({
  name: 'iotbase_rule_evaluations_total',
  help: '规则评估次数',
  labelNames: ['trigger', 'matched'],
  registers: [metricsRegistry],
});

const ruleActions = new Counter({
  name: 'iotbase_rule_actions_total',
  help: '规则动作执行结果',
  labelNames: ['type', 'outcome'],
  registers: [metricsRegistry],
});

const ruleQueueJobs = new Counter({
  name: 'iotbase_rule_queue_jobs_total',
  help: '规则动作队列事件',
  labelNames: ['outcome'],
  registers: [metricsRegistry],
});

const ruleQueueDepth = new Gauge({
  name: 'iotbase_rule_queue_depth',
  help: '规则动作队列任务数',
  labelNames: ['state'],
  registers: [metricsRegistry],
});

const errors = new Counter({
  name: 'iotbase_errors_total',
  help: '平台错误计数',
  labelNames: ['component', 'status'],
  registers: [metricsRegistry],
});

export const metrics = {
  registry: metricsRegistry,
  httpRequests,
  httpDuration,
  mqttMessages,
  mqttDropped,
  rateLimited,
  ruleEvaluations,
  ruleActions,
  ruleQueueJobs,
  ruleQueueDepth,
  errors,
} as const;

export function recordHttpRequest(
  method: string,
  route: string,
  status: number,
  durationSeconds: number,
): void {
  const statusLabel = String(status);
  httpRequests.inc({ method, route, status: statusLabel });
  httpDuration.observe({ method, route, status: statusLabel }, durationSeconds);
  if (status >= 500) errors.inc({ component: 'http', status: statusLabel });
}

export function recordMqttMessage(kind: string): void {
  mqttMessages.inc({ kind });
}

export function recordMqttDropped(reason: string): void {
  mqttDropped.inc({ reason });
}

export function recordRateLimited(scope: string): void {
  rateLimited.inc({ scope });
}

export function recordRuleEvaluation(trigger: string, matched: boolean): void {
  ruleEvaluations.inc({ trigger, matched: matched ? 'true' : 'false' });
}

export function recordRuleAction(type: string, outcome: string): void {
  ruleActions.inc({ type, outcome });
}

export function recordRuleQueue(outcome: string): void {
  ruleQueueJobs.inc({ outcome });
}

export function setRuleQueueDepth(state: string, value: number): void {
  ruleQueueDepth.set({ state }, value);
}

export function recordError(component: string, status: string | number = 'error'): void {
  errors.inc({ component, status: String(status) });
}

export async function renderMetrics(): Promise<{ contentType: string; body: string }> {
  return {
    contentType: metricsRegistry.contentType,
    body: await metricsRegistry.metrics(),
  };
}
