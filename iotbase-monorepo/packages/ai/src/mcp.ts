import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

export interface McpServerConfig {
  transport: 'sse' | 'http';
  url: string;
  headers?: Record<string, string>;
}

export interface McpTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpConnection {
  tools: McpTool[];
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  close: () => Promise<void>;
}

/** 连接远程 MCP 服务（SSE / Streamable HTTP），不执行本地 stdio 命令 */
export async function connectMcpServer(config: McpServerConfig): Promise<McpConnection> {
  const url = new URL(config.url);
  const requestInit: RequestInit = { headers: config.headers ?? {} };
  const transport =
    config.transport === 'sse'
      ? new SSEClientTransport(url, { requestInit })
      : new StreamableHTTPClientTransport(url, { requestInit });
  const client = new Client({ name: 'iotbase-ai', version: '0.1.0' });

  await Promise.race([
    client.connect(transport),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('MCP 连接超时（15 秒）')), 15_000);
    }),
  ]);

  const listed = await client.listTools();
  const tools: McpTool[] = (listed.tools ?? []).map((tool) => ({
    name: tool.name,
    description: tool.description ?? tool.name,
    inputSchema:
      tool.inputSchema && typeof tool.inputSchema === 'object'
        ? (tool.inputSchema as Record<string, unknown>)
        : { type: 'object', properties: {} },
  }));

  return {
    tools,
    callTool: (name, args) => client.callTool({ name, arguments: args }),
    close: async () => {
      await client.close().catch(() => undefined);
    },
  };
}
