export interface TsdbConfig {
  /** taosAdapter REST 地址，如 http://127.0.0.1:6041 */
  url: string;
  username?: string;
  password?: string;
}

interface TsdbRawResult {
  code: number;
  desc?: string;
  column_meta?: Array<[string, string, number]>;
  data?: unknown[][];
  rows?: number;
}

export class TsdbError extends Error {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
    this.name = 'TsdbError';
  }
}

/** 转义字符串字面量 */
export function tsdbString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
}

/** 标识符（库/表/列/标签名）只允许字母数字下划线 */
export function tsdbIdent(value: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(value)) {
    throw new TsdbError(`非法 TDengine 标识符: ${value}`, -1);
  }
  return value;
}

const TYPE_MAP: Record<string, string> = {
  TIMESTAMP: 'timestamp',
  INT: 'int',
  BIGINT: 'bigint',
  FLOAT: 'float',
  DOUBLE: 'double',
  SMALLINT: 'smallint',
  TINYINT: 'tinyint',
  BOOL: 'bool',
  BINARY: 'string',
  NCHAR: 'string',
  JSON: 'json',
  VARCHAR: 'string',
};

export type TsdbRow = Record<string, unknown>;

/**
 * TDengine 3 REST 客户端（taosAdapter，/rest/sql）。
 * 不依赖原生驱动，跨平台可用。
 */
export class TsdbClient {
  private readonly baseUrl: string;
  private readonly authHeader: string;

  constructor(config: TsdbConfig) {
    this.baseUrl = config.url.replace(/\/+$/, '');
    const username = config.username ?? 'root';
    const password = config.password ?? 'taosdata';
    this.authHeader = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`;
  }

  private async request(sql: string): Promise<TsdbRawResult> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/rest/sql`, {
        method: 'POST',
        headers: {
          Authorization: this.authHeader,
          'Content-Type': 'text/plain',
        },
        body: sql,
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      throw new TsdbError(
        `TDengine 连接失败：${error instanceof Error ? error.message : String(error)}`,
        -1,
      );
    }
    const text = await response.text();
    let parsed: TsdbRawResult;
    try {
      parsed = JSON.parse(text) as TsdbRawResult;
    } catch {
      throw new TsdbError(`TDengine 响应解析失败 (HTTP ${response.status}): ${text.slice(0, 200)}`, -1);
    }
    if (parsed.code !== 0) {
      throw new TsdbError(parsed.desc ?? `TDengine 错误 code=${parsed.code}`, parsed.code);
    }
    return parsed;
  }

  /** 执行 SQL，返回原始结果 */
  async exec(sql: string): Promise<TsdbRawResult> {
    return this.request(sql);
  }

  /** 查询并映射为对象数组（列名来自 column_meta） */
  async query<T extends TsdbRow = TsdbRow>(sql: string): Promise<T[]> {
    const result = await this.request(sql);
    const columns = (result.column_meta ?? []).map((meta) => meta[0]);
    const rows = result.data ?? [];
    return rows.map((row) => {
      const record: TsdbRow = {};
      columns.forEach((name, index) => {
        record[name] = row[index];
      });
      return record as T;
    });
  }

  /** 查询第一行 */
  async queryOne<T extends TsdbRow = TsdbRow>(sql: string): Promise<T | null> {
    const rows = await this.query<T>(sql);
    return rows[0] ?? null;
  }

  /** 带类型的列信息，便于调试 */
  async columns(sql: string): Promise<Array<{ name: string; type: string }>> {
    const result = await this.request(sql);
    return (result.column_meta ?? []).map((meta) => ({
      name: meta[0],
      type: TYPE_MAP[meta[1]?.toUpperCase() ?? ''] ?? meta[1],
    }));
  }

  async ping(): Promise<boolean> {
    try {
      await this.request('SELECT SERVER_VERSION()');
      return true;
    } catch {
      return false;
    }
  }
}
