import mysql, {
  type Pool,
  type PoolConnection,
  type ResultSetHeader,
  type RowDataPacket,
} from 'mysql2/promise';

export interface DbConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  connectionLimit?: number;
}

export class Db {
  readonly pool: Pool;

  constructor(config: DbConfig) {
    this.pool = mysql.createPool({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      connectionLimit: config.connectionLimit ?? 10,
      waitForConnections: true,
      queueLimit: 0,
      charset: 'utf8mb4_unicode_ci',
      // 统一按北京时间返回 DATETIME 字符串，避免跨时区偏移
      timezone: '+08:00',
      dateStrings: true,
      decimalNumbers: true,
      jsonStrings: true,
      // MySQL 8 caching_sha2_password：本地/内网开发允许获取 RSA 公钥；
      // 生产环境建议启用 TLS（ssl）或改用已知 serverPublicKey。
      allowPublicKeyRetrieval: true,
    });
  }

  /** 查询多行 */
  async rows<T extends object = RowDataPacket>(sql: string, params: unknown[] = []): Promise<T[]> {
    const [result] = await this.pool.query(sql, params);
    return result as T[];
  }

  /** 查询单行 */
  async first<T extends object = RowDataPacket>(
    sql: string,
    params: unknown[] = [],
  ): Promise<T | null> {
    const rows = await this.rows<T>(sql, params);
    return rows[0] ?? null;
  }

  /** 执行写入语句，返回 affectedRows / insertId */
  async execute(sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
    const [result] = await this.pool.query(sql, params);
    return result as ResultSetHeader;
  }

  async transaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  async ping(): Promise<boolean> {
    try {
      await this.pool.query('SELECT 1');
      return true;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export function createDb(config: DbConfig): Db {
  return new Db(config);
}

export interface SqlFragment {
  sql: string;
  params: unknown[];
}
