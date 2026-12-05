import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

/**
 * 幂等执行 scripts/init/*.sql。
 * 用法：pnpm db:init（在 iotbase-monorepo 下），可配置 DB_* 环境变量。
 *
 * SQL 目录定位顺序：
 * 1. DB_INIT_DIR（显式指定，找不到直接报错）；
 * 2. 从当前模块目录与工作目录逐级向上查找 `scripts/init`（兼容 pnpm 在 packages/db 下执行）。
 */
const moduleDir = dirname(fileURLToPath(import.meta.url));

function listSqlFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

function locateInitDir(): { dir: string | null; searched: string[] } {
  if (process.env.DB_INIT_DIR) {
    const explicit = resolve(process.env.DB_INIT_DIR);
    return { dir: existsSync(explicit) ? explicit : null, searched: [explicit] };
  }

  const candidates: string[] = [];
  for (const start of [moduleDir, process.cwd()]) {
    let current = start;
    for (let depth = 0; depth < 8; depth++) {
      candidates.push(resolve(current, 'scripts/init'));
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }

  const searched = [...new Set(candidates)];
  for (const candidate of searched) {
    if (existsSync(candidate)) {
      return { dir: candidate, searched };
    }
  }
  return { dir: null, searched };
}

async function main(): Promise<void> {
  const { dir, searched } = locateInitDir();
  const host = process.env.DB_HOST ?? '127.0.0.1';
  const port = Number(process.env.DB_PORT ?? 3306);
  const user = process.env.DB_USER ?? 'root';
  const password = process.env.DB_PASSWORD ?? 'iotbase123';
  const database = process.env.DB_NAME ?? 'iotbase';

  if (!dir) {
    console.error('[db:init] SQL 目录不存在，已查找以下位置：');
    for (const path of searched) console.error(`  - ${path}`);
    console.error('[db:init] 可通过 DB_INIT_DIR 显式指定 SQL 目录。');
    process.exit(1);
  }

  const files = listSqlFiles(dir);
  if (files.length === 0) {
    console.log(`[db:init] ${dir} 下没有需要执行的 SQL 文件`);
    return;
  }

  console.log(`[db:init] SQL 目录：${dir}`);
  const conn = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    multipleStatements: true,
    charset: 'utf8mb4_unicode_ci',
    // MySQL 8 默认 caching_sha2_password：本地/内网开发允许获取 RSA 公钥；
    // 生产环境建议启用 TLS（ssl）或改用已知 serverPublicKey。
    allowPublicKeyRetrieval: true,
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
