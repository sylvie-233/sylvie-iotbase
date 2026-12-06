import { chatCompletion, type ChatMessage, type ToolCall, type ToolDefinition } from '@iotbase/ai';
import type {
  AiAgentItem,
  Paginated,
  AiApprovalItem,
  AiAuditItem,
  AiChatResult,
  AiCitation,
  AiConversationItem,
  AiMessageItem,
  AiRiskLevel,
  AiToolCallInfo,
  AuthUser,
} from '@iotbase/types';
import { buildPaginated, normalizePage, nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import { env } from '../config/env.js';
import {
  sqlCountAiAudit,
  sqlDeleteConversation,
  sqlInsertAiAudit,
  sqlInsertApproval,
  sqlInsertConversation,
  sqlInsertMessage,
  sqlSelectAiAudit,
  sqlSelectApprovalById,
  sqlSelectConversationById,
  sqlSelectConversations,
  sqlSelectMessages,
  sqlSelectPendingApproval,
  sqlSelectRecentMessages,
  sqlUpdateApproval,
  sqlUpdateConversation,
  sqlUpdateMessageToolCalls,
  type AiApprovalRow,
  type AiAuditRow,
  type AiConversationRow,
  type AiMessageRow,
} from '../sql/ai.sql.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import { aiAgentService } from './ai-agent.service.js';
import { aiKnowledgeService } from './ai-knowledge.service.js';
import { aiSkillService } from './ai-skill.service.js';
import { aiMcpService } from './ai-mcp.service.js';
import { aiModelService } from './ai-model.service.js';
import {
  canUseTool,
  executeBuiltinTool,
  getBuiltinTool,
  listBuiltinTools,
  type BuiltinTool,
} from './ai-tool.service.js';

const log = moduleLogger('ai-chat');

interface AgentRuntime {
  agent: AiAgentItem;
  virtual: boolean;
}

interface McpToolBinding {
  callName: string;
  serverId: number;
  toolName: string;
}

interface ChatContext {
  model: Awaited<ReturnType<typeof aiModelService.resolve>>;
  tools: ToolDefinition[];
  toolRisks: Map<string, AiRiskLevel>;
  mcpBindings: Map<string, McpToolBinding>;
  citations: AiCitation[];
  systemPrompt: string;
}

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

function parseToolCalls(raw: unknown): AiToolCallInfo[] | null {
  const parsed = parseJson<unknown>(raw, null);
  if (!Array.isArray(parsed)) return null;
  const calls = parsed
    .map((item): AiToolCallInfo | null => {
      if (!item || typeof item !== 'object') return null;
      const value = item as Record<string, unknown>;
      const fn = (value.function ?? {}) as Record<string, unknown>;
      const args =
        value.arguments && typeof value.arguments === 'object'
          ? (value.arguments as Record<string, unknown>)
          : parseJson<Record<string, unknown>>(fn.arguments, {});
      const name = String(value.name ?? fn.name ?? '');
      const id = String(value.id ?? '');
      if (!id || !name) return null;
      return {
        id,
        name,
        arguments: args,
        status: (value.status as AiToolCallInfo['status']) ?? 'success',
        result: value.result,
        error: typeof value.error === 'string' ? value.error : undefined,
      };
    })
    .filter((item): item is AiToolCallInfo => item !== null);
  return calls.length > 0 ? calls : null;
}

function toMessageItem(row: AiMessageRow): AiMessageItem {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    toolCalls: parseToolCalls(row.tool_calls),
    citations: parseJson<AiCitation[] | null>(row.citations, null),
    createdAt: row.created_at,
  };
}

function toConversation(row: AiConversationRow): AiConversationItem {
  return {
    id: row.id,
    title: row.title,
    agentId: row.agent_id,
    agentName: row.agent_name ?? null,
    status: row.status,
    messageCount: Number(row.message_count ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toApproval(row: AiApprovalRow): AiApprovalItem {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    summary: row.summary,
    toolCalls: parseJson<AiApprovalItem['toolCalls']>(row.tool_calls, []),
    status: row.status,
    createdAt: row.created_at,
  };
}

function toAudit(row: AiAuditRow): AiAuditItem {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    action: row.action,
    conversationId: row.conversation_id,
    toolKey: row.tool_key,
    args: parseJson<unknown>(row.args, null),
    status: row.status,
    error: row.error,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

function toChatMessages(rows: AiMessageRow[]): ChatMessage[] {
  const messages: ChatMessage[] = [];
  for (const row of rows) {
    if (row.role === 'assistant') {
      const toolCalls = parseToolCalls(row.tool_calls);
      if (toolCalls && toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          content: row.content ?? null,
          tool_calls: toolCalls.map((call): ToolCall => ({
            id: call.id,
            type: 'function',
            function: {
              name: call.name,
              arguments: JSON.stringify(call.arguments ?? {}),
            },
          })),
        });
      } else if (row.content) {
        messages.push({ role: 'assistant', content: row.content });
      }
      continue;
    }
    if (row.role === 'tool') {
      messages.push({
        role: 'tool',
        content: row.content ?? '',
        tool_call_id: row.tool_call_id ?? undefined,
        name: row.tool_name ?? undefined,
      });
      continue;
    }
    if (row.role === 'user' || row.role === 'system') {
      messages.push({ role: row.role, content: row.content ?? '' });
    }
  }
  return messages;
}

function virtualAgent(modelId: number): AiAgentItem {
  return {
    id: 0,
    name: '默认助手',
    description: '未配置 Agent 时使用只读工具',
    systemPrompt:
      '你是 IoTBase 物联网平台助手。可以查询产品、设备、遥测、告警、规则与场景；回答简洁、准确，涉及设备控制时先说明影响。',
    modelId,
    modelName: null,
    toolKeys: listBuiltinTools()
      .filter((tool) => tool.risk === 'read')
      .map((tool) => tool.key),
    skillIds: [],
    mcpServerIds: [],
    knowledgeBaseId: null,
    knowledgeBaseName: null,
    enabled: true,
    createdAt: '',
    updatedAt: '',
  };
}

class AiChatService {
  async listConversations(user: AuthUser): Promise<AiConversationItem[]> {
    const fragment = sqlSelectConversations(user.id, 100);
    const rows = await db.rows<AiConversationRow>(fragment.sql, fragment.params);
    return rows.map(toConversation);
  }

  async getConversation(user: AuthUser, id: number): Promise<AiConversationItem> {
    const row = await db.first<AiConversationRow>(...toArgs(sqlSelectConversationById(id)));
    if (!row || row.user_id !== user.id) throw notFound('对话不存在');
    return toConversation(row);
  }

  async createConversation(
    user: AuthUser,
    input: { agentId?: number | null; title?: string },
  ): Promise<AiConversationItem> {
    if (input.agentId) {
      const agent = await aiAgentService.get(input.agentId);
      if (!agent.enabled) throw badRequest('Agent 已停用');
    }
    const at = nowDateTime();
    const fragment = sqlInsertConversation({
      userId: user.id,
      agentId: input.agentId ?? null,
      title: input.title?.trim().slice(0, 128) || '新对话',
      at,
    });
    const result = await db.execute(fragment.sql, fragment.params);
    return this.getConversation(user, result.insertId);
  }

  async removeConversation(user: AuthUser, id: number): Promise<void> {
    await this.getConversation(user, id);
    await db.transaction(async (conn) => {
      await conn.query('DELETE FROM iot_ai_message WHERE conversation_id = ?', [id]);
      await conn.query('DELETE FROM iot_ai_approval WHERE conversation_id = ?', [id]);
      const fragment = sqlDeleteConversation(id);
      await conn.query(fragment.sql, fragment.params);
    });
  }

  async listMessages(user: AuthUser, conversationId: number): Promise<AiMessageItem[]> {
    await this.getConversation(user, conversationId);
    const fragment = sqlSelectMessages(conversationId, 200);
    const rows = await db.rows<AiMessageRow>(fragment.sql, fragment.params);
    return rows.map(toMessageItem);
  }

  private async insertMessage(input: {
    conversationId: number;
    role: AiMessageRow['role'];
    content: string | null;
    toolCalls?: unknown;
    citations?: AiCitation[] | null;
    toolCallId?: string | null;
    toolName?: string | null;
  }): Promise<AiMessageItem> {
    const fragment = sqlInsertMessage({
      conversationId: input.conversationId,
      role: input.role,
      content: input.content,
      toolCalls: input.toolCalls ?? null,
      citations: input.citations ?? null,
      toolCallId: input.toolCallId ?? null,
      toolName: input.toolName ?? null,
      at: nowDateTime(),
    });
    const result = await db.execute(fragment.sql, fragment.params);
    const row = await db.first<AiMessageRow>('SELECT * FROM iot_ai_message WHERE id = ? LIMIT 1', [
      result.insertId,
    ]);
    if (!row) throw notFound('消息写入失败');
    return toMessageItem(row);
  }

  private async recentChatMessages(conversationId: number): Promise<ChatMessage[]> {
    const fragment = sqlSelectRecentMessages(conversationId, Math.max(6, env.ai.contextMessages));
    const rows = await db.rows<AiMessageRow>(fragment.sql, fragment.params);
    return toChatMessages(rows);
  }

  private async lastUserContent(conversationId: number): Promise<string> {
    const row = await db.first<AiMessageRow>(
      `SELECT * FROM iot_ai_message WHERE conversation_id = ? AND role = 'user'
       ORDER BY id DESC LIMIT 1`,
      [conversationId],
    );
    return row?.content ?? '';
  }

  private async resolveAgent(conversation: AiConversationRow): Promise<AgentRuntime> {
    if (conversation.agent_id) {
      const agent = await aiAgentService.get(conversation.agent_id);
      if (!agent.enabled) throw badRequest('对话使用的 Agent 已停用');
      return { agent, virtual: false };
    }
    const agents = await aiAgentService.list();
    const first = agents.find((item) => item.enabled);
    if (first) return { agent: first, virtual: false };
    const defaultModel = (await aiModelService.list()).find((item) => item.enabled);
    if (!defaultModel) throw badRequest('尚未配置 AI 模型');
    return { agent: virtualAgent(defaultModel.id), virtual: true };
  }

  private async buildContext(
    conversation: AiConversationRow,
    user: AuthUser,
    query: string,
  ): Promise<ChatContext> {
    const { agent } = await this.resolveAgent(conversation);
    const model = await aiModelService.resolve(agent.modelId || null);
    const skills = await aiSkillService.getMany(agent.skillIds);
    const skillToolKeys = skills.flatMap((skill) => skill.toolKeys);
    const toolKeys = [...new Set([...agent.toolKeys, ...skillToolKeys])];
    const tools: ToolDefinition[] = [];
    const toolRisks = new Map<string, AiRiskLevel>();
    for (const key of toolKeys) {
      const tool = getBuiltinTool(key);
      if (!tool || !canUseTool(tool, user)) continue;
      tools.push({
        type: 'function',
        function: {
          name: tool.key,
          description: tool.description,
          parameters: tool.parameters,
        },
      });
      toolRisks.set(tool.key, tool.risk);
    }

    const mcpBindings = new Map<string, McpToolBinding>();
    for (const serverId of agent.mcpServerIds.slice(0, 10)) {
      try {
        const server = await aiMcpService.get(serverId);
        if (!server.enabled) continue;
        const mcpTools = await aiMcpService.listTools(serverId);
        for (const mcpTool of mcpTools.slice(0, 50)) {
          const prefix = `mcp_${serverId}_`;
          const safeName = mcpTool.name.replace(/[^a-zA-Z0-9_-]/g, '_');
          const callName = `${prefix}${safeName}`.slice(0, 64);
          if (mcpBindings.has(callName)) continue;
          mcpBindings.set(callName, {
            callName,
            serverId,
            toolName: mcpTool.name,
          });
          tools.push({
            type: 'function',
            function: {
              name: callName,
              description: `[MCP ${server.name}] ${mcpTool.description}`.slice(0, 1024),
              parameters: mcpTool.inputSchema,
            },
          });
          toolRisks.set(callName, 'danger');
        }
      } catch (error) {
        log.warn({ err: error, serverId }, 'MCP 工具加载失败');
      }
    }

    let citations: AiCitation[] = [];
    if (agent.knowledgeBaseId && query.trim()) {
      try {
        citations = await aiKnowledgeService.search(agent.knowledgeBaseId, query);
      } catch (error) {
        log.warn({ err: error, kbId: agent.knowledgeBaseId }, '知识库检索失败');
      }
    }

    const knowledgeText =
      citations.length > 0
        ? `\n\n以下是知识库检索到的资料，回答时优先参考并注明文档标题：\n${citations
            .map((item, index) => `[${index + 1}] ${item.title}\n${item.content}`)
            .join('\n\n')}`
        : '';
    const skillPrompt =
      skills.length > 0
        ? `\n\n启用的 Skill：\n${skills
            .map((skill) => `【${skill.name}】${skill.prompt}`)
            .join('\n')}`
        : '';
    const systemPrompt = `${agent.systemPrompt}${skillPrompt}

当前时间：${nowDateTime()}（北京时间）
你可以调用提供的工具完成查询或操作。仅调用必要的工具；工具返回错误时如实说明。
高风险工具（设备指令、属性设置、创建规则、MCP 工具）需要用户确认后才能执行。
不要编造设备、遥测或告警数据；没有权限时说明缺少的权限。${knowledgeText}`;

    return { model, tools, toolRisks, mcpBindings, citations, systemPrompt };
  }

  private async executeToolCall(
    call: AiToolCallInfo,
    user: AuthUser,
    context: ChatContext,
    conversationId: number,
  ): Promise<{ content: string; status: AiToolCallInfo['status'] }> {
    const started = Date.now();
    const binding = context.mcpBindings.get(call.name);
    try {
      let result: unknown;
      if (binding) {
        result = await aiMcpService.callTool(binding.serverId, binding.toolName, call.arguments);
      } else {
        const executed = await executeBuiltinTool(call.name, call.arguments, user);
        if (!executed.ok) {
          await this.recordAudit({
            user,
            action: 'tool',
            conversationId,
            toolKey: call.name,
            args: call.arguments,
            status: 'failed',
            error: executed.error ?? '执行失败',
            durationMs: Date.now() - started,
          });
          return {
            content: JSON.stringify({ ok: false, error: executed.error ?? '执行失败' }),
            status: 'failed',
          };
        }
        result = executed.result;
      }
      await this.recordAudit({
        user,
        action: 'tool',
        conversationId,
        toolKey: call.name,
        args: call.arguments,
        status: 'ok',
        error: null,
        durationMs: Date.now() - started,
      });
      return { content: JSON.stringify({ ok: true, result }).slice(0, 20_000), status: 'success' };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.recordAudit({
        user,
        action: 'tool',
        conversationId,
        toolKey: call.name,
        args: call.arguments,
        status: 'failed',
        error: message,
        durationMs: Date.now() - started,
      });
      return { content: JSON.stringify({ ok: false, error: message }), status: 'failed' };
    }
  }

  private async runLoop(
    conversation: AiConversationRow,
    user: AuthUser,
    context: ChatContext,
  ): Promise<AiChatResult> {
    for (let round = 0; round < Math.max(1, env.ai.maxToolRounds); round += 1) {
      const history = await this.recentChatMessages(conversation.id);
      const started = Date.now();
      const completion = await chatCompletion({
        baseUrl: context.model.row.base_url,
        apiKey: context.model.apiKey,
        model: context.model.row.model,
        messages: [{ role: 'system', content: context.systemPrompt }, ...history],
        tools: context.tools.length > 0 ? context.tools : undefined,
        temperature: Number(context.model.row.temperature),
        maxTokens: Number(context.model.row.max_tokens),
        timeoutMs: env.ai.requestTimeoutMs,
      });
      await this.recordAudit({
        user,
        action: 'model',
        conversationId: conversation.id,
        toolKey: null,
        args: { round, model: context.model.row.model, toolCalls: completion.toolCalls.length },
        status: 'ok',
        error: null,
        durationMs: Date.now() - started,
      });

      if (completion.toolCalls.length === 0) {
        const message = await this.insertMessage({
          conversationId: conversation.id,
          role: 'assistant',
          content: completion.content ?? '（模型没有返回内容）',
          citations: context.citations.length > 0 ? context.citations : null,
        });
        await db.execute(
          ...toArgs(sqlUpdateConversation(conversation.id, { status: 'active' }, nowDateTime())),
        );
        const messages = await this.listMessages(user, conversation.id);
        return { status: 'completed', message, messages };
      }

      const calls: AiToolCallInfo[] = completion.toolCalls.map((call) => ({
        id: call.id,
        name: call.function.name,
        arguments: parseJson<Record<string, unknown>>(call.function.arguments, {}),
        status: 'pending',
      }));
      const dangerous = calls.filter((call) => {
        const risk = context.toolRisks.get(call.name);
        return risk === undefined || risk === 'danger';
      });

      if (dangerous.length > 0) {
        const assistantMessage = await this.insertMessage({
          conversationId: conversation.id,
          role: 'assistant',
          content: completion.content ?? null,
          toolCalls: calls,
        });
        const summary = `AI 请求执行 ${calls
          .map((call) => call.name)
          .join('、')
          .slice(0, 200)}`;
        const approvalFragment = sqlInsertApproval({
          conversationId: conversation.id,
          messageId: assistantMessage.id,
          summary,
          toolCalls: calls.map((call) => ({
            id: call.id,
            name: call.name,
            arguments: call.arguments,
            risk: context.toolRisks.get(call.name) ?? 'danger',
          })),
          requestedBy: user.id,
          at: nowDateTime(),
        });
        const approvalResult = await db.execute(approvalFragment.sql, approvalFragment.params);
        await db.execute(
          ...toArgs(
            sqlUpdateConversation(conversation.id, { status: 'waiting_approval' }, nowDateTime()),
          ),
        );
        const approvalRow = await db.first<AiApprovalRow>(
          ...toArgs(sqlSelectApprovalById(approvalResult.insertId)),
        );
        const messages = await this.listMessages(user, conversation.id);
        return {
          status: 'approval_required',
          approval: approvalRow ? toApproval(approvalRow) : undefined,
          messages,
        };
      }

      const assistantMessage = await this.insertMessage({
        conversationId: conversation.id,
        role: 'assistant',
        content: completion.content ?? null,
        toolCalls: calls,
      });
      for (const call of calls) {
        const executed = await this.executeToolCall(call, user, context, conversation.id);
        call.status = executed.status;
        await this.insertMessage({
          conversationId: conversation.id,
          role: 'tool',
          content: executed.content,
          toolCallId: call.id,
          toolName: call.name,
        });
      }
      await db.execute(...toArgs(sqlUpdateMessageToolCalls(assistantMessage.id, calls)));
    }

    const message = await this.insertMessage({
      conversationId: conversation.id,
      role: 'assistant',
      content: '工具调用次数达到上限，已停止本轮操作。请缩小问题范围后重试。',
      citations: context.citations.length > 0 ? context.citations : null,
    });
    await db.execute(
      ...toArgs(sqlUpdateConversation(conversation.id, { status: 'active' }, nowDateTime())),
    );
    return {
      status: 'completed',
      message,
      messages: await this.listMessages(user, conversation.id),
    };
  }

  async chat(user: AuthUser, conversationId: number, content: string): Promise<AiChatResult> {
    const conversation = await db.first<AiConversationRow>(
      ...toArgs(sqlSelectConversationById(conversationId)),
    );
    if (!conversation || conversation.user_id !== user.id) throw notFound('对话不存在');
    if (conversation.status === 'waiting_approval') {
      throw conflict('当前对话有待确认操作，请先确认或拒绝');
    }
    const text = content.trim();
    if (!text) throw badRequest('请输入消息内容');
    if (text.length > 4000) throw badRequest('单条消息最多 4000 字');

    await this.insertMessage({
      conversationId,
      role: 'user',
      content: text,
    });
    if (conversation.title === '新对话') {
      await db.execute(
        ...toArgs(
          sqlUpdateConversation(conversationId, { title: text.slice(0, 40) }, nowDateTime()),
        ),
      );
    } else {
      await db.execute(...toArgs(sqlUpdateConversation(conversationId, {}, nowDateTime())));
    }

    const context = await this.buildContext(conversation, user, text);
    try {
      const result = await this.runLoop(conversation, user, context);
      await this.recordAudit({
        user,
        action: 'chat',
        conversationId,
        toolKey: null,
        args: { status: result.status },
        status: 'ok',
        error: null,
        durationMs: null,
      });
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.recordAudit({
        user,
        action: 'chat',
        conversationId,
        toolKey: null,
        args: { content: text.slice(0, 200) },
        status: 'failed',
        error: message,
        durationMs: null,
      });
      await db.execute(
        ...toArgs(sqlUpdateConversation(conversationId, { status: 'active' }, nowDateTime())),
      );
      throw error;
    }
  }

  async decideApproval(
    user: AuthUser,
    approvalId: number,
    decision: 'approve' | 'reject',
  ): Promise<AiChatResult> {
    const approval = await db.first<AiApprovalRow>(...toArgs(sqlSelectApprovalById(approvalId)));
    if (!approval) throw notFound('确认记录不存在');
    if (approval.status !== 'pending') throw conflict('该操作已处理');
    const conversation = await db.first<AiConversationRow>(
      ...toArgs(sqlSelectConversationById(approval.conversation_id)),
    );
    if (!conversation || conversation.user_id !== user.id) throw notFound('对话不存在');

    const calls = parseJson<AiApprovalItem['toolCalls']>(approval.tool_calls, []);
    const agentContext = await this.buildContext(
      conversation,
      user,
      await this.lastUserContent(conversation.id),
    );

    const executedStatus = new Map<string, AiToolCallInfo['status']>();
    for (const call of calls) {
      if (decision === 'reject') {
        executedStatus.set(call.id, 'skipped');
        await this.insertMessage({
          conversationId: conversation.id,
          role: 'tool',
          content: JSON.stringify({ ok: false, error: '用户拒绝执行该操作' }),
          toolCallId: call.id,
          toolName: call.name,
        });
        continue;
      }
      const executed = await this.executeToolCall(
        {
          id: call.id,
          name: call.name,
          arguments: call.arguments,
          status: 'pending',
        },
        user,
        agentContext,
        conversation.id,
      );
      executedStatus.set(call.id, executed.status);
      await this.insertMessage({
        conversationId: conversation.id,
        role: 'tool',
        content: executed.content,
        toolCallId: call.id,
        toolName: call.name,
      });
    }
    if (approval.message_id) {
      const messageRow = await db.first<AiMessageRow>(
        'SELECT * FROM iot_ai_message WHERE id = ? LIMIT 1',
        [approval.message_id],
      );
      const storedCalls = parseToolCalls(messageRow?.tool_calls) ?? [];
      for (const call of storedCalls) {
        const status = executedStatus.get(call.id);
        if (status) call.status = status;
      }
      await db.execute(...toArgs(sqlUpdateMessageToolCalls(approval.message_id, storedCalls)));
    }

    await db.execute(
      ...toArgs(
        sqlUpdateApproval(
          approvalId,
          decision === 'approve' ? 'approved' : 'rejected',
          user.id,
          nowDateTime(),
        ),
      ),
    );
    await db.execute(
      ...toArgs(sqlUpdateConversation(conversation.id, { status: 'active' }, nowDateTime())),
    );
    await this.recordAudit({
      user,
      action: 'approval',
      conversationId: conversation.id,
      toolKey: calls
        .map((call) => call.name)
        .join(',')
        .slice(0, 128),
      args: { decision, approvalId },
      status: 'ok',
      error: null,
      durationMs: null,
    });

    return this.runLoop(conversation, user, agentContext);
  }

  async pendingApproval(user: AuthUser, conversationId: number): Promise<AiApprovalItem | null> {
    await this.getConversation(user, conversationId);
    const row = await db.first<AiApprovalRow>(...toArgs(sqlSelectPendingApproval(conversationId)));
    return row ? toApproval(row) : null;
  }

  async listAudit(query: { page?: number; pageSize?: number }): Promise<Paginated<AiAuditItem>> {
    const { page, pageSize, offset } = normalizePage(query);
    const listFragment = sqlSelectAiAudit(pageSize, offset);
    const countFragment = sqlCountAiAudit();
    const [rows, countRow] = await Promise.all([
      db.rows<AiAuditRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return {
      ...buildPaginated(rows.map(toAudit), countRow?.total ?? 0, page, pageSize),
    };
  }

  private async recordAudit(input: {
    user: AuthUser;
    action: string;
    conversationId: number | null;
    toolKey: string | null;
    args: unknown;
    status: string;
    error: string | null;
    durationMs: number | null;
  }): Promise<void> {
    try {
      const fragment = sqlInsertAiAudit({
        userId: input.user.id,
        username: input.user.username,
        action: input.action,
        conversationId: input.conversationId,
        toolKey: input.toolKey,
        args: input.args,
        status: input.status,
        error: input.error,
        durationMs: input.durationMs,
        at: nowDateTime(),
      });
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      log.warn({ err: error }, 'AI 审计写入失败');
    }
  }
}

export const aiChatService = new AiChatService();
