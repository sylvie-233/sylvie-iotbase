import { createLogger, type Logger } from '@iotbase/logger';

export const logger: Logger = createLogger({ name: 'iotbase-api' });

export function moduleLogger(module: string): Logger {
  return logger.child({ module });
}
