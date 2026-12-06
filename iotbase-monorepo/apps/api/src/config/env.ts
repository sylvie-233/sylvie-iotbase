import 'dotenv/config';
import { resolve } from 'node:path';

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? value : fallback;
}

function envBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.toLowerCase());
}

const nodeEnv = process.env.NODE_ENV ?? 'development';
const jwtSecret = process.env.JWT_SECRET ?? 'iotbase-dev-secret-change-me';
const redisEnabled = envBool('REDIS_ENABLED', true);

if (nodeEnv === 'production' && jwtSecret === 'iotbase-dev-secret-change-me') {
  throw new Error('生产环境必须配置 JWT_SECRET');
}

export const env = {
  nodeEnv,
  isProduction: nodeEnv === 'production',
  port: envInt('API_PORT', 3000),
  logLevel: process.env.LOG_LEVEL ?? 'info',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:3001',

  jwt: {
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  },

  db: {
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: envInt('DB_PORT', 3306),
    user: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? 'iotbase123',
    database: process.env.DB_NAME ?? 'iotbase',
    connectionLimit: envInt('DB_POOL_SIZE', 10),
  },

  redis: {
    enabled: redisEnabled,
    host: process.env.REDIS_HOST ?? '127.0.0.1',
    port: envInt('REDIS_PORT', 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    db: envInt('REDIS_DB', 0),
  },

  tsdb: {
    url: process.env.TDENGINE_URL ?? 'http://127.0.0.1:6041',
    username: process.env.TDENGINE_USER ?? 'root',
    password: process.env.TDENGINE_PASSWORD ?? 'taosdata',
    database: process.env.TDENGINE_DB ?? 'iotbase',
    keepDays: envInt('TDENGINE_KEEP_DAYS', 365),
  },

  mqtt: {
    enabled: envBool('MQTT_ENABLED', true),
    url: process.env.MQTT_URL ?? 'mqtt://127.0.0.1:1883',
    /** 平台内部服务账号（EMQX HTTP 认证回调放行） */
    username: process.env.MQTT_USERNAME ?? 'iotbase-service',
    password: process.env.MQTT_PASSWORD ?? 'iotbase-service-secret',
    shareGroup: process.env.MQTT_SHARE_GROUP ?? 'iotbase',
    clientId: process.env.MQTT_CLIENT_ID ?? `iotbase-api-${process.pid}`,
  },

  emqx: {
    /** EMQX 回调鉴权头，与 emqx.conf 中 x-emqx-token 保持一致 */
    callbackToken: process.env.EMQX_CALLBACK_TOKEN ?? 'iotbase-callback',
  },

  jobs: {
    /** 离线巡检与指令超时补偿 */
    enabled: envBool('JOBS_ENABLED', true),
    deviceSweepIntervalMs: envInt('DEVICE_SWEEP_INTERVAL_MS', 60_000),
    commandSweepIntervalMs: envInt('COMMAND_SWEEP_INTERVAL_MS', 60_000),
    /** 指令超过该秒数仍未应答则由后台补偿为超时 */
    commandTimeoutSeconds: envInt('COMMAND_SWEEP_TIMEOUT_SEC', 120),
  },

  ota: {
    /** 固件包本地存储目录（生产可挂载 RustFS / S3 网关到该目录） */
    storageDir: resolve(process.env.OTA_STORAGE_DIR ?? 'storage/ota'),
    maxFileBytes: envInt('OTA_MAX_FILE_MB', 64) * 1024 * 1024,
    /** 设备侧可访问的 API 基地址，用于生成固件下载 URL */
    downloadBaseUrl: (
      process.env.OTA_DOWNLOAD_BASE_URL ?? `http://localhost:${envInt('API_PORT', 3000)}`
    ).replace(/\/+$/, ''),
    /** 下载 URL 签名密钥，默认复用 JWT_SECRET */
    downloadSecret: process.env.OTA_DOWNLOAD_SECRET ?? jwtSecret,
    downloadTtlSeconds: envInt('OTA_DOWNLOAD_TTL_SEC', 86_400),
    /** 设备超过该分钟数仍停在非终态则标记 timeout */
    timeoutMinutes: envInt('OTA_TIMEOUT_MINUTES', 30),
    sweepIntervalMs: envInt('OTA_SWEEP_INTERVAL_MS', 60_000),
  },

  observability: {
    /** OpenTelemetry 默认关闭，本地 / 容器启用 obs profile 后置 true */
    otelEnabled: envBool('OTEL_ENABLED', false),
    otelEndpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318',
    serviceName: process.env.OTEL_SERVICE_NAME ?? 'iotbase-api',
    /** 配置后 Prometheus 抓取需要携带 Bearer Token */
    metricsToken: process.env.METRICS_TOKEN || undefined,
    /** Grafana 告警回调鉴权（可选） */
    alertToken: process.env.OBSERVABILITY_ALERT_TOKEN || undefined,
  },

  ai: {
    /** API Key 加密密钥，默认复用 JWT_SECRET */
    secretKey: process.env.AI_SECRET_KEY ?? jwtSecret,
    /** 没有配置模型时，可用环境变量引导创建默认 DeepSeek 模型 */
    deepseekApiKey: process.env.DEEPSEEK_API_KEY || undefined,
    defaultProvider: process.env.AI_DEFAULT_PROVIDER ?? 'deepseek',
    defaultBaseUrl: process.env.AI_DEFAULT_BASE_URL ?? 'https://api.deepseek.com/v1',
    defaultModel: process.env.AI_DEFAULT_MODEL ?? 'deepseek-chat',
    requestTimeoutMs: envInt('AI_REQUEST_TIMEOUT_MS', 90_000),
    maxToolRounds: envInt('AI_MAX_TOOL_ROUNDS', 5),
    contextMessages: envInt('AI_CONTEXT_MESSAGES', 30),
    knowledgeTopK: envInt('AI_KNOWLEDGE_TOP_K', 5),
  },

  queue: {
    /** 规则动作异步队列（依赖 Redis） */
    enabled: envBool('RULE_QUEUE_ENABLED', true) && redisEnabled,
    workerEnabled: envBool('RULE_WORKER_ENABLED', true),
    concurrency: envInt('RULE_WORKER_CONCURRENCY', 5),
    attempts: envInt('RULE_QUEUE_ATTEMPTS', 3),
    maxDepth: envInt('RULE_QUEUE_MAX_DEPTH', 5000),
    prefix: process.env.RULE_QUEUE_PREFIX ?? 'iotbase-bull',
  },
} as const;
