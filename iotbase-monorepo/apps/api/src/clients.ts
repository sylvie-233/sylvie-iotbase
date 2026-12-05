import { Cache } from '@iotbase/cache';
import { createDb } from '@iotbase/db';
import { TsdbClient } from '@iotbase/tsdb';
import { env } from './config/env.js';

export const db = createDb({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  connectionLimit: env.db.connectionLimit,
});

export const cache = env.redis.enabled
  ? Cache.redis({
      host: env.redis.host,
      port: env.redis.port,
      password: env.redis.password,
      db: env.redis.db,
      keyPrefix: 'iotbase:',
    })
  : Cache.memory();

export const tsdb = new TsdbClient({
  url: env.tsdb.url,
  username: env.tsdb.username,
  password: env.tsdb.password,
});
