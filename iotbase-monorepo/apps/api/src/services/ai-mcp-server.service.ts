import { createMcpHttpHandler, type McpHttpHandler } from '@iotbase/ai';
import type { AuthUser } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import { sqlInsertAiAudit } from '../sql/ai.sql.js';
import { moduleLogger } from '../utils/logger.js';
import type { AiApiKeyAuth } from './ai-api-key.service.js';
import {
  canUseTool,
  executeBuiltinTool,
  getBuiltinTool,
  listBuiltinTools,
} from './ai-tool.service.js';

const log = moduleLogger('ai-mcp-server');

interface KeyHandler {
  fingerprint: string;
  handler: McpHttpHandler;
}

function syntheticUser(auth: AiApiKeyAuth): AuthUser {
  return {
    id: 0,
    username: auth.username,
    name: auth.keyName,
    email: null,
    roles: [],
    permissions: auth.permissions,
    isSuperAdmin: false,
  };
}

/**
 * 将 IoTBase 内置工具通过 MCP Streamable HTTP 暴露给外部客户端。
 * 使用 API Key 鉴权，工具集合按 Key 的权限点过滤。
 */
class AiMcpServerService {
  private handlers = new Map<number, KeyHandler>();

  private handlerFor(auth: AiApiKeyAuth): McpHttpHandler {
    const fingerprint = [...auth.permissions].sort().join(',');
    const cached = this.handlers.get(auth.keyId);
    if (cached && cached.fingerprint === fingerprint) return cached.handler;
    if (cached) void cached.handler.closeAll().catch(() => undefined);

    const user = syntheticUser(auth);
    const handler = createMcpHttpHandler({
      name: 'iotbase-mcp',
      version: '0.1.0',
      getTools: () =>
        listBuiltinTools()
          .map((info) => ({ info, tool: getBuiltinTool(info.key) }))
          .filter((item) => item.tool && canUseTool(item.tool, user))
          .map((item) => ({
            name: item.info.key,
            description: item.info.description,
            inputSchema: item.tool!.parameters,
            execute: async (args: Record<string, unknown>) => {
              const started = Date.now();
              const result = await executeBuiltinTool(item.info.key, args, user);
              try {
                const fragment = sqlInsertAiAudit({
                  userId: null,
                  username: auth.username,
                  action: 'mcp_tool',
                  conversationId: null,
                  toolKey: item.info.key,
                  args,
                  status: result.ok ? 'ok' : 'failed',
                  error: result.error ?? null,
                  durationMs: Date.now() - started,
                  at: nowDateTime(),
                });
                await db.execute(fragment.sql, fragment.params);
              } catch (error) {
                log.warn({ err: error }, 'MCP 工具审计写入失败');
              }
              return result;
            },
          })),
    });
    this.handlers.set(auth.keyId, { fingerprint, handler });
    return handler;
  }

  async handleRequest(request: Request, auth: AiApiKeyAuth): Promise<Response> {
    return this.handlerFor(auth).handleRequest(request);
  }

  async closeAll(): Promise<void> {
    const handlers = [...this.handlers.values()];
    this.handlers.clear();
    await Promise.allSettled(handlers.map((item) => item.handler.closeAll()));
  }
}

export const aiMcpServerService = new AiMcpServerService();
