import { randomUUID } from 'node:crypto';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

export interface McpExposedTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<{
    ok: boolean;
    result?: unknown;
    error?: string;
  }>;
}

export interface McpHttpHandlerOptions {
  name?: string;
  version?: string;
  /** 每次 tools/list 时动态获取当前凭证可见的工具 */
  getTools: () => McpExposedTool[];
}

export interface McpHttpHandler {
  handleRequest: (request: Request) => Promise<Response>;
  closeAll: () => Promise<void>;
}

interface Session {
  transport: WebStandardStreamableHTTPServerTransport;
  server: Server;
  lastAt: number;
}

/** 创建 Streamable HTTP MCP 服务端（Hono / Fetch 环境可直接返回 Response） */
export function createMcpHttpHandler(options: McpHttpHandlerOptions): McpHttpHandler {
  const sessions = new Map<string, Session>();
  const maxSessions = 200;

  async function createSession(): Promise<Session> {
    const server = new Server(
      { name: options.name ?? 'iotbase-mcp', version: options.version ?? '0.1.0' },
      { capabilities: { tools: {} } },
    );

    server.setRequestHandler(ListToolsRequestSchema, async () => {
      return {
        tools: options.getTools().map((tool) => ({
          name: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        })),
      };
    });

    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const tool = options.getTools().find((item) => item.name === request.params.name);
      if (!tool) {
        return {
          content: [{ type: 'text' as const, text: `未知工具：${request.params.name}` }],
          isError: true,
        };
      }
      const args =
        request.params.arguments && typeof request.params.arguments === 'object'
          ? (request.params.arguments as Record<string, unknown>)
          : {};
      const result = await tool
        .execute(args)
        .catch((error): { ok: boolean; result?: unknown; error?: string } => ({
          ok: false,
          error: error instanceof Error ? error.message : String(error),
        }));
      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify(
              result.ok ? { ok: true, result: result.result } : { ok: false, error: result.error },
            ).slice(0, 20_000),
          },
        ],
        isError: !result.ok,
      };
    });

    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
    });
    await server.connect(transport);
    const session: Session = { transport, server, lastAt: Date.now() };
    transport.onclose = () => {
      const id = transport.sessionId;
      if (id) sessions.delete(id);
    };
    return session;
  }

  async function trim(): Promise<void> {
    if (sessions.size <= maxSessions) return;
    const entries = [...sessions.entries()].sort((a, b) => a[1].lastAt - b[1].lastAt);
    for (const [id, session] of entries.slice(0, sessions.size - maxSessions)) {
      sessions.delete(id);
      await session.transport.close().catch(() => undefined);
    }
  }

  return {
    async handleRequest(request: Request): Promise<Response> {
      const sessionHeader = request.headers.get('mcp-session-id');
      let session = sessionHeader ? sessions.get(sessionHeader) : undefined;
      if (!session) {
        session = await createSession();
        await trim();
      }
      session.lastAt = Date.now();
      const response = await session.transport.handleRequest(request);
      const sessionId = session.transport.sessionId;
      if (sessionId) sessions.set(sessionId, session);
      return response;
    },
    async closeAll(): Promise<void> {
      const entries = [...sessions.values()];
      sessions.clear();
      await Promise.allSettled(entries.map((session) => session.transport.close()));
    },
  };
}
