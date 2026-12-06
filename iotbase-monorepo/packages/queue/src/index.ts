import { Queue, Worker, type ConnectionOptions, type JobsOptions, type Processor } from 'bullmq';

export interface QueueRedisOptions {
  host: string;
  port: number;
  password?: string;
  db?: number;
  /** BullMQ 键前缀，便于多环境共用 Redis 时隔离 */
  prefix?: string;
}

export interface QueueDefinition {
  name: string;
  connection: QueueRedisOptions;
}

function connectionOptions(options: QueueRedisOptions): ConnectionOptions {
  return {
    host: options.host,
    port: options.port,
    password: options.password,
    db: options.db ?? 0,
    // BullMQ Worker 需要关闭 ioredis 的请求重试上限
    maxRetriesPerRequest: null,
  };
}

/** 创建 BullMQ 队列 */
export function createJobQueue<T extends object = Record<string, unknown>>(
  definition: QueueDefinition,
  defaultJobOptions?: JobsOptions,
): Queue<T> {
  return new Queue<T>(definition.name, {
    connection: connectionOptions(definition.connection),
    prefix: definition.connection.prefix ?? 'iotbase',
    defaultJobOptions: {
      removeOnComplete: 1000,
      removeOnFail: 5000,
      ...defaultJobOptions,
    },
  });
}

/** 创建 BullMQ Worker（同一 Redis 连接配置） */
export function createJobWorker<T extends object = Record<string, unknown>, R = unknown>(
  definition: QueueDefinition,
  processor: Processor<T, R>,
  options: { concurrency?: number } = {},
): Worker<T, R> {
  return new Worker<T, R>(definition.name, processor, {
    connection: connectionOptions(definition.connection),
    prefix: definition.connection.prefix ?? 'iotbase',
    concurrency: options.concurrency ?? 5,
  });
}

export { Queue, Worker };
export type { JobsOptions, Processor };
