import { pino, type Logger, type LoggerOptions } from 'pino';

export type { Logger };

export interface CreateLoggerOptions {
  name?: string;
  level?: string;
  /** 开发环境彩色输出；默认 NODE_ENV !== 'production' */
  pretty?: boolean;
}

const REDACT_PATHS = [
  'req.headers.authorization',
  'password',
  'secret',
  'deviceSecret',
  'token',
  '*.password',
  '*.secret',
];

export function createLogger(options: CreateLoggerOptions = {}): Logger {
  const pretty = options.pretty ?? process.env.NODE_ENV !== 'production';
  const config: LoggerOptions = {
    name: options.name,
    level: options.level ?? process.env.LOG_LEVEL ?? 'info',
    redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
    base: undefined,
    timestamp: pino.stdTimeFunctions.isoTime,
  };
  if (pretty) {
    config.transport = {
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:yyyy-mm-dd HH:MM:ss',
        ignore: 'pid,hostname',
      },
    };
  }
  return pino(config);
}

let rootLogger: Logger | null = null;

export function getRootLogger(): Logger {
  if (!rootLogger) rootLogger = createLogger({ name: 'iotbase' });
  return rootLogger;
}

/** 按业务模块派生子日志 */
export function moduleLogger(moduleName: string): Logger {
  return getRootLogger().child({ module: moduleName });
}
