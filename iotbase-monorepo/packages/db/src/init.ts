import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';

/**
 * 幂等执行 scripts/init/*.sql。
 * 用法：pnpm db:init（在 iotbase-monorepo 下），可配置 DB_* 环境变量。
 */
async function main(): Promise<void> {
  const dir = process.env.DB_INIT_DIR ?? resolve(process.cwd(), '../../scripts/init');
  const host = process.env.DB_HOST ?? '127.0.0.1';
  const port = Number(process.env.DB_PORT ?? 3306);
  const user = process.env.DB_USER ?? 'root';
  const password = process.env.DB_PASSWORD ?? 'iotbase123';
  const database = process.env.DB_NAME ?? 'iotbase';

  if (!existsSync(dir)) {
    console.error(`[db:init] SQL 目录不存在：${dir}`);
    process.exit(1);
  }

  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort();
  if (files.length === 0) {
    console.log('[db:init] 没有需要执行的 SQL 文件');
    return;
  }

  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    multipleStatements: true,
    charset: 'utf8mb4_unicode_ci',
  });
  try {
    for (const file of files) {
      const sql = readFileSync(resolve(dir, file), 'utf8');
      console.log(`[db:init] 执行 ${file} ...`);
      await conn.query(sql);
    }
    console.log(`[db:init] 完成，共 ${files.length} 个文件`);
  } finally {
    await conn.end();
  }
}

main().catch((error) => {
  console.error('[db:init] 失败：', error);
  process.exit(1);
});
