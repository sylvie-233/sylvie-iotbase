import type { RuleConditionResult } from '@iotbase/types';
import {
  recordRateLimited,
  recordRuleQueue,
  setRuleQueueDepth,
  withSpan,
} from '@iotbase/observability';
import { createJobQueue, createJobWorker } from '@iotbase/queue';
import { env } from '../config/env.js';
import { moduleLogger } from '../utils/logger.js';

const log = moduleLogger('rule-queue');

export interface QueuedRuleAction {
  ruleId: number;
  devicePk: number;
  triggerType: 'threshold' | 'event' | 'offline';
  source: Record<string, unknown>;
  results: RuleConditionResult[];
  logic: 'AND' | 'OR';
  matched: boolean;
}

export type RuleActionProcessor = (data: QueuedRuleAction) => Promise<void>;
export type EnqueueResult = 'queued' | 'unavailable' | 'full';

const definition = {
  name: 'rule-actions',
  connection: {
    host: env.redis.host,
    port: env.redis.port,
    password: env.redis.password,
    db: env.redis.db,
    prefix: env.queue.prefix,
  },
};

let queue: ReturnType<typeof createJobQueue<QueuedRuleAction>> | null = null;
let worker: ReturnType<typeof createJobWorker<QueuedRuleAction>> | null = null;

export function isRuleQueueEnabled(): boolean {
  return env.queue.enabled;
}

export function startRuleQueue(processor: RuleActionProcessor): void {
  if (!env.queue.enabled || queue) {
    if (!env.queue.enabled) log.info('规则动作队列未启用，动作将在事件循环内同步执行');
    return;
  }
  try {
    queue = createJobQueue<QueuedRuleAction>(definition, {
      attempts: Math.max(1, env.queue.attempts),
      backoff: { type: 'exponential', delay: 1000 },
    });
    queue.on('error', (error) => log.warn({ err: error }, '规则动作队列错误'));

    if (env.queue.workerEnabled) {
      worker = createJobWorker<QueuedRuleAction>(
        definition,
        async (job) => {
          await withSpan('rule.action.job', () => processor(job.data), {
            'rule.id': job.data.ruleId,
            'device.pk': job.data.devicePk,
            'rule.trigger': job.data.triggerType,
          });
        },
        { concurrency: Math.max(1, env.queue.concurrency) },
      );
      worker.on('completed', () => recordRuleQueue('completed'));
      worker.on('failed', (job, error) => {
        recordRuleQueue('failed');
        log.warn({ err: error, jobId: job?.id }, '规则动作任务执行失败');
      });
      worker.on('error', (error) => log.warn({ err: error }, '规则动作 Worker 错误'));
    }
    log.info(
      {
        concurrency: env.queue.concurrency,
        attempts: env.queue.attempts,
        maxDepth: env.queue.maxDepth,
        worker: env.queue.workerEnabled,
      },
      '规则动作队列已启动',
    );
  } catch (error) {
    queue = null;
    worker = null;
    log.warn({ err: error }, '规则动作队列启动失败，将回退为同步执行');
  }
}

/** 入队规则动作；队列不可用时返回 unavailable，由调用方回退同步执行 */
export async function enqueueRuleAction(data: QueuedRuleAction): Promise<EnqueueResult> {
  if (!queue) return 'unavailable';
  try {
    const counts = await queue.getJobCounts('waiting', 'active', 'delayed');
    const waiting = Number(counts.waiting ?? 0);
    const active = Number(counts.active ?? 0);
    const delayed = Number(counts.delayed ?? 0);
    setRuleQueueDepth('waiting', waiting);
    setRuleQueueDepth('active', active);
    setRuleQueueDepth('delayed', delayed);
    if (waiting + active + delayed >= env.queue.maxDepth) {
      recordRuleQueue('rejected');
      recordRateLimited('rule_queue');
      log.warn({ maxDepth: env.queue.maxDepth }, '规则动作队列已满，丢弃本次触发');
      return 'full';
    }
    await queue.add('execute', data, {
      attempts: Math.max(1, env.queue.attempts),
      backoff: { type: 'exponential', delay: 1000 },
    });
    recordRuleQueue('enqueued');
    return 'queued';
  } catch (error) {
    recordRuleQueue('enqueue_failed');
    log.warn({ err: error }, '规则动作入队失败，回退同步执行');
    return 'unavailable';
  }
}

/** 在 /api/metrics 抓取时刷新队列深度指标 */
export async function collectRuleQueueMetrics(): Promise<void> {
  if (!queue) return;
  try {
    const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed');
    for (const [state, value] of Object.entries(counts)) {
      setRuleQueueDepth(state, Number(value) || 0);
    }
  } catch {
    // 队列不可用时忽略
  }
}

export async function stopRuleQueue(): Promise<void> {
  const currentWorker = worker;
  const currentQueue = queue;
  worker = null;
  queue = null;
  if (currentWorker) await currentWorker.close().catch(() => undefined);
  if (currentQueue) await currentQueue.close().catch(() => undefined);
}
