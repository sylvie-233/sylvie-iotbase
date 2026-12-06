import { connectMcpServer, type McpConnection, type McpTool } from '@iotbase/ai';
import type { AiMcpServerInput, AiMcpServerItem } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlDeleteMcpServer,
  sqlInsertMcpServer,
  sqlSelectMcpServerById,
  sqlSelectMcpServers,
  sqlUpdateMcpServer,
  type AiMcpServerRow,
} from '../sql/ai.sql.js';
import { decryptSecret, encryptSecret, maskedStoredSecret } from '../utils/secrets.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';

const log = moduleLogger('ai-mcp');

function parseJson<T>(raw: unknown, fallback: T): T {
  if (raw === null || raw === undefined) return fallback;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return raw as T;
}

function toItem(row: AiMcpServerRow): AiMcpServerItem {
  return {
    id: row.id,
    name: row.name,
    transport: row.transport,
    url: row.url,
    apiKeyMasked: maskedStoredSecret(row.api_key_encrypted),
    headers: parseJson<Record<string, string>>(row.headers, {}),
    enabled: Boolean(row.enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

class AiMcpService {
  private connections = new Map<number, { fingerprint: string; connection: McpConnection }>();

  private fingerprint(row: AiMcpServerRow): string {
    return `${row.transport}|${row.url}|${row.api_key_encrypted ?? ''}|${JSON.stringify(row.headers ?? {})}`;
  }

  private async closeServer(id: number): Promise<void> {
    const cached = this.connections.get(id);
    if (!cached) return;
    this.connections.delete(id);
    await cached.connection.close().catch(() => undefined);
  }

  async list(): Promise<AiMcpServerItem[]> {
    const rows = await db.rows<AiMcpServerRow>(sqlSelectMcpServers().sql);
    return rows.map(toItem);
  }

  async get(id: number): Promise<AiMcpServerItem> {
    const row = await db.first<AiMcpServerRow>(...toArgs(sqlSelectMcpServerById(id)));
    if (!row) throw notFound('MCP 服务器不存在');
    return toItem(row);
  }

  private async getRow(id: number): Promise<AiMcpServerRow> {
    const row = await db.first<AiMcpServerRow>(...toArgs(sqlSelectMcpServerById(id)));
    if (!row) throw notFound('MCP 服务器不存在');
    return row;
  }

  async create(input: AiMcpServerInput, operatorId: number): Promise<AiMcpServerItem> {
    const url = input.url.trim();
    if (!/^https?:\/\//i.test(url)) throw badRequest('MCP URL 必须是 http(s) 地址');
    if (!input.name.trim()) throw badRequest('请输入 MCP 名称');
    const apiKey = input.apiKey?.trim();
    const at = nowDateTime();
    const fragment = sqlInsertMcpServer({
      name: input.name.trim(),
      transport: input.transport,
      url,
      apiKeyEncrypted: apiKey ? encryptSecret(apiKey) : null,
      headers: input.headers ?? {},
      enabled: input.enabled === false ? 0 : 1,
      createdBy: operatorId,
      at,
    });
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.get(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw conflict('MCP 名称已存在');
      throw error;
    }
  }

  async update(id: number, input: Partial<AiMcpServerInput>): Promise<AiMcpServerItem> {
    await this.getRow(id);
    const url = input.url?.trim();
    if (url && !/^https?:\/\//i.test(url)) throw badRequest('MCP URL 必须是 http(s) 地址');
    const apiKey = input.apiKey?.trim();
    const fragment = sqlUpdateMcpServer(
      id,
      {
        name: input.name?.trim(),
        transport: input.transport,
        url,
        apiKeyEncrypted: apiKey ? encryptSecret(apiKey) : undefined,
        headers: input.headers,
        enabled: input.enabled === undefined ? undefined : input.enabled ? 1 : 0,
      },
      nowDateTime(),
    );
    try {
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw conflict('MCP 名称已存在');
      throw error;
    }
    await this.closeServer(id);
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.getRow(id);
    await this.closeServer(id);
    const fragment = sqlDeleteMcpServer(id);
    await db.execute(fragment.sql, fragment.params);
  }

  private async connectionFor(row: AiMcpServerRow): Promise<McpConnection> {
    if (!row.enabled) throw badRequest('MCP 服务器已停用');
    const fingerprint = this.fingerprint(row);
    const cached = this.connections.get(row.id);
    if (cached && cached.fingerprint === fingerprint) return cached.connection;
    if (cached) await cached.connection.close().catch(() => undefined);
    const headers = parseJson<Record<string, string>>(row.headers, {});
    const apiKey = decryptSecret(row.api_key_encrypted);
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const connection = await connectMcpServer({
      transport: row.transport,
      url: row.url,
      headers,
    });
    this.connections.set(row.id, { fingerprint, connection });
    return connection;
  }

  async listTools(id: number): Promise<McpTool[]> {
    const row = await this.getRow(id);
    try {
      const connection = await this.connectionFor(row);
      return connection.tools;
    } catch (error) {
      await this.closeServer(id);
      log.warn({ err: error, server: row.name }, 'MCP 工具列表获取失败');
      throw new Error(`MCP 连接失败：${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async callTool(id: number, toolName: string, args: Record<string, unknown>): Promise<unknown> {
    const row = await this.getRow(id);
    const connection = await this.connectionFor(row);
    return connection.callTool(toolName, args);
  }

  async closeAll(): Promise<void> {
    const entries = [...this.connections.values()];
    this.connections.clear();
    await Promise.allSettled(entries.map((item) => item.connection.close()));
  }
}

export const aiMcpService = new AiMcpService();
