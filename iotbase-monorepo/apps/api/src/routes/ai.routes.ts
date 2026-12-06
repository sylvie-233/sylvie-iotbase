import { createRoute, z } from '@hono/zod-openapi';
import { Permissions } from '@iotbase/types';
import type { App } from '../app.js';
import { requirePermission } from '../middleware/auth.js';
import {
  aiAgentInputSchema,
  aiAgentUpdateSchema,
  aiApiKeyInputSchema,
  aiApprovalDecisionSchema,
  aiAuditQuerySchema,
  aiChatInputSchema,
  aiConversationInputSchema,
  aiDocumentInputSchema,
  aiDocumentParamSchema,
  aiIdParamSchema,
  aiKnowledgeBaseInputSchema,
  aiKnowledgeSearchSchema,
  aiMcpServerInputSchema,
  aiMcpServerUpdateSchema,
  aiModelInputSchema,
  aiModelUpdateSchema,
  aiSkillInputSchema,
  aiSkillUpdateSchema,
} from '../schemas/ai.schema.js';
import {
  aiAgentSchema,
  aiApiKeySchema,
  aiApprovalSchema,
  aiAuditSchema,
  aiSkillSchema,
  aiChatResultSchema,
  aiCitationSchema,
  aiConversationSchema,
  aiDocumentSchema,
  aiKnowledgeBaseSchema,
  aiMcpServerSchema,
  aiMcpToolSchema,
  aiMessageSchema,
  aiModelSchema,
  aiToolSchema,
} from '../schemas/ai.models.js';
import { paginatedSchema } from '../schemas/models.js';
import { aiAgentService } from '../services/ai-agent.service.js';
import { aiApiKeyService } from '../services/ai-api-key.service.js';
import { aiChatService } from '../services/ai-chat.service.js';
import { aiKnowledgeService } from '../services/ai-knowledge.service.js';
import { aiMcpServerService } from '../services/ai-mcp-server.service.js';
import { aiMcpService } from '../services/ai-mcp.service.js';
import { aiModelService } from '../services/ai-model.service.js';
import { aiSkillService } from '../services/ai-skill.service.js';
import { listBuiltinTools } from '../services/ai-tool.service.js';
import { apiResponseSchema, ErrorResponses, okBody } from '../utils/response.js';

const listModelsRoute = createRoute({
  method: 'get',
  path: '/api/ai/models',
  tags: ['AI'],
  summary: 'AI 模型配置列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_VIEW)] as const,
  responses: {
    200: {
      description: '模型列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiModelSchema)) } },
    },
    ...ErrorResponses,
  },
});

const createModelRoute = createRoute({
  method: 'post',
  path: '/api/ai/models',
  tags: ['AI'],
  summary: '新增 AI 模型（API Key 加密保存）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: aiModelInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建后的模型',
      content: { 'application/json': { schema: apiResponseSchema(aiModelSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateModelRoute = createRoute({
  method: 'put',
  path: '/api/ai/models/{id}',
  tags: ['AI'],
  summary: '更新 AI 模型（API Key 留空则保留）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    params: aiIdParamSchema,
    body: { content: { 'application/json': { schema: aiModelUpdateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新后的模型',
      content: { 'application/json': { schema: apiResponseSchema(aiModelSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteModelRoute = createRoute({
  method: 'delete',
  path: '/api/ai/models/{id}',
  tags: ['AI'],
  summary: '删除 AI 模型',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

const providersRoute = createRoute({
  method: 'get',
  path: '/api/ai/providers',
  tags: ['AI'],
  summary: '模型供应商预设',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_VIEW)] as const,
  responses: {
    200: {
      description: '供应商预设',
      content: {
        'application/json': {
          schema: apiResponseSchema(
            z.array(z.object({ provider: z.string(), baseUrl: z.string(), model: z.string() })),
          ),
        },
      },
    },
    ...ErrorResponses,
  },
});

const listAgentsRoute = createRoute({
  method: 'get',
  path: '/api/ai/agents',
  tags: ['AI'],
  summary: 'Agent 列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_VIEW)] as const,
  responses: {
    200: {
      description: 'Agent 列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiAgentSchema)) } },
    },
    ...ErrorResponses,
  },
});

const createAgentRoute = createRoute({
  method: 'post',
  path: '/api/ai/agents',
  tags: ['AI'],
  summary: '创建 Agent',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: aiAgentInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建后的 Agent',
      content: { 'application/json': { schema: apiResponseSchema(aiAgentSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateAgentRoute = createRoute({
  method: 'put',
  path: '/api/ai/agents/{id}',
  tags: ['AI'],
  summary: '更新 Agent',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    params: aiIdParamSchema,
    body: { content: { 'application/json': { schema: aiAgentUpdateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新后的 Agent',
      content: { 'application/json': { schema: apiResponseSchema(aiAgentSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteAgentRoute = createRoute({
  method: 'delete',
  path: '/api/ai/agents/{id}',
  tags: ['AI'],
  summary: '删除 Agent',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

const toolsRoute = createRoute({
  method: 'get',
  path: '/api/ai/tools',
  tags: ['AI'],
  summary: '内置工具列表（按风险与权限）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_VIEW)] as const,
  responses: {
    200: {
      description: '工具列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiToolSchema)) } },
    },
    ...ErrorResponses,
  },
});

const listKnowledgeBasesRoute = createRoute({
  method: 'get',
  path: '/api/ai/knowledge-bases',
  tags: ['AI'],
  summary: '知识库列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_VIEW)] as const,
  responses: {
    200: {
      description: '知识库列表',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(aiKnowledgeBaseSchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const createKnowledgeBaseRoute = createRoute({
  method: 'post',
  path: '/api/ai/knowledge-bases',
  tags: ['AI'],
  summary: '创建知识库',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    body: {
      content: { 'application/json': { schema: aiKnowledgeBaseInputSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '创建后的知识库',
      content: { 'application/json': { schema: apiResponseSchema(aiKnowledgeBaseSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteKnowledgeBaseRoute = createRoute({
  method: 'delete',
  path: '/api/ai/knowledge-bases/{id}',
  tags: ['AI'],
  summary: '删除知识库',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

const listDocumentsRoute = createRoute({
  method: 'get',
  path: '/api/ai/knowledge-bases/{id}/documents',
  tags: ['AI'],
  summary: '知识库文档列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_VIEW)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '文档列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiDocumentSchema)) } },
    },
    ...ErrorResponses,
  },
});

const addDocumentRoute = createRoute({
  method: 'post',
  path: '/api/ai/knowledge-bases/{id}/documents',
  tags: ['AI'],
  summary: '添加文档（自动切分并建立 Redis 索引）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    params: aiIdParamSchema,
    body: { content: { 'application/json': { schema: aiDocumentInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '添加后的文档',
      content: { 'application/json': { schema: apiResponseSchema(aiDocumentSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteDocumentRoute = createRoute({
  method: 'delete',
  path: '/api/ai/knowledge-bases/{id}/documents/{documentId}',
  tags: ['AI'],
  summary: '删除知识库文档',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: { params: aiDocumentParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

const searchKnowledgeRoute = createRoute({
  method: 'post',
  path: '/api/ai/knowledge-bases/{id}/search',
  tags: ['AI'],
  summary: '知识库 BM25 检索预览',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_VIEW)] as const,
  request: {
    params: aiIdParamSchema,
    body: { content: { 'application/json': { schema: aiKnowledgeSearchSchema } }, required: true },
  },
  responses: {
    200: {
      description: '检索结果',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiCitationSchema)) } },
    },
    ...ErrorResponses,
  },
});

const listMcpServersRoute = createRoute({
  method: 'get',
  path: '/api/ai/mcp-servers',
  tags: ['AI'],
  summary: 'MCP 服务器列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_VIEW)] as const,
  responses: {
    200: {
      description: 'MCP 列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiMcpServerSchema)) } },
    },
    ...ErrorResponses,
  },
});

const createMcpServerRoute = createRoute({
  method: 'post',
  path: '/api/ai/mcp-servers',
  tags: ['AI'],
  summary: '新增 MCP 服务器',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: aiMcpServerInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建后的 MCP',
      content: { 'application/json': { schema: apiResponseSchema(aiMcpServerSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateMcpServerRoute = createRoute({
  method: 'put',
  path: '/api/ai/mcp-servers/{id}',
  tags: ['AI'],
  summary: '更新 MCP 服务器',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    params: aiIdParamSchema,
    body: {
      content: { 'application/json': { schema: aiMcpServerUpdateSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '更新后的 MCP',
      content: { 'application/json': { schema: apiResponseSchema(aiMcpServerSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteMcpServerRoute = createRoute({
  method: 'delete',
  path: '/api/ai/mcp-servers/{id}',
  tags: ['AI'],
  summary: '删除 MCP 服务器',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

const mcpToolsRoute = createRoute({
  method: 'get',
  path: '/api/ai/mcp-servers/{id}/tools',
  tags: ['AI'],
  summary: '测试 MCP 连接并返回工具',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: 'MCP 工具列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiMcpToolSchema)) } },
    },
    ...ErrorResponses,
  },
});

const listConversationsRoute = createRoute({
  method: 'get',
  path: '/api/ai/conversations',
  tags: ['AI'],
  summary: '当前用户的 AI 对话列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_CHAT)] as const,
  responses: {
    200: {
      description: '对话列表',
      content: {
        'application/json': { schema: apiResponseSchema(z.array(aiConversationSchema)) },
      },
    },
    ...ErrorResponses,
  },
});

const createConversationRoute = createRoute({
  method: 'post',
  path: '/api/ai/conversations',
  tags: ['AI'],
  summary: '创建 AI 对话',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_CHAT)] as const,
  request: {
    body: {
      content: { 'application/json': { schema: aiConversationInputSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '创建后的对话',
      content: { 'application/json': { schema: apiResponseSchema(aiConversationSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteConversationRoute = createRoute({
  method: 'delete',
  path: '/api/ai/conversations/{id}',
  tags: ['AI'],
  summary: '删除 AI 对话',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_CHAT)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

const messagesRoute = createRoute({
  method: 'get',
  path: '/api/ai/conversations/{id}/messages',
  tags: ['AI'],
  summary: '对话消息列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_CHAT)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '消息列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiMessageSchema)) } },
    },
    ...ErrorResponses,
  },
});

const chatRoute = createRoute({
  method: 'post',
  path: '/api/ai/conversations/{id}/chat',
  tags: ['AI'],
  summary: '发送消息并执行工具调用（高风险操作返回待确认）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_CHAT)] as const,
  request: {
    params: aiIdParamSchema,
    body: { content: { 'application/json': { schema: aiChatInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: 'AI 回复',
      content: { 'application/json': { schema: aiChatResultSchema } },
    },
    ...ErrorResponses,
  },
});

const pendingApprovalRoute = createRoute({
  method: 'get',
  path: '/api/ai/conversations/{id}/approval',
  tags: ['AI'],
  summary: '查询对话待确认操作',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_CHAT)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '待确认操作（可为 null）',
      content: {
        'application/json': { schema: apiResponseSchema(aiApprovalSchema.nullable()) },
      },
    },
    ...ErrorResponses,
  },
});

const decideApprovalRoute = createRoute({
  method: 'post',
  path: '/api/ai/approvals/{id}',
  tags: ['AI'],
  summary: '确认或拒绝 AI 高风险操作',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_CHAT)] as const,
  request: {
    params: aiIdParamSchema,
    body: {
      content: { 'application/json': { schema: aiApprovalDecisionSchema } },
      required: true,
    },
  },
  responses: {
    200: {
      description: '处理后继续生成的回复',
      content: { 'application/json': { schema: aiChatResultSchema } },
    },
    ...ErrorResponses,
  },
});

const auditRoute = createRoute({
  method: 'get',
  path: '/api/ai/audit',
  tags: ['AI'],
  summary: 'AI 操作审计',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: { query: aiAuditQuerySchema },
  responses: {
    200: {
      description: '审计分页列表',
      content: { 'application/json': { schema: paginatedSchema(aiAuditSchema) } },
    },
    ...ErrorResponses,
  },
});

const listSkillsRoute = createRoute({
  method: 'get',
  path: '/api/ai/skills',
  tags: ['AI'],
  summary: 'Skill 列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_VIEW)] as const,
  responses: {
    200: {
      description: 'Skill 列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiSkillSchema)) } },
    },
    ...ErrorResponses,
  },
});

const createSkillRoute = createRoute({
  method: 'post',
  path: '/api/ai/skills',
  tags: ['AI'],
  summary: '创建 Skill（提示词 + 工具集）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: aiSkillInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建后的 Skill',
      content: { 'application/json': { schema: apiResponseSchema(aiSkillSchema) } },
    },
    ...ErrorResponses,
  },
});

const updateSkillRoute = createRoute({
  method: 'put',
  path: '/api/ai/skills/{id}',
  tags: ['AI'],
  summary: '更新 Skill',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    params: aiIdParamSchema,
    body: { content: { 'application/json': { schema: aiSkillUpdateSchema } }, required: true },
  },
  responses: {
    200: {
      description: '更新后的 Skill',
      content: { 'application/json': { schema: apiResponseSchema(aiSkillSchema) } },
    },
    ...ErrorResponses,
  },
});

const deleteSkillRoute = createRoute({
  method: 'delete',
  path: '/api/ai/skills/{id}',
  tags: ['AI'],
  summary: '删除 Skill',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '删除成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

const listApiKeysRoute = createRoute({
  method: 'get',
  path: '/api/ai/api-keys',
  tags: ['AI'],
  summary: '开放 MCP API Key 列表',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  responses: {
    200: {
      description: 'API Key 列表',
      content: { 'application/json': { schema: apiResponseSchema(z.array(aiApiKeySchema)) } },
    },
    ...ErrorResponses,
  },
});

const createApiKeyRoute = createRoute({
  method: 'post',
  path: '/api/ai/api-keys',
  tags: ['AI'],
  summary: '创建开放 MCP API Key（仅创建时返回明文）',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: {
    body: { content: { 'application/json': { schema: aiApiKeyInputSchema } }, required: true },
  },
  responses: {
    200: {
      description: '创建结果（含一次性明文 Key）',
      content: {
        'application/json': {
          schema: apiResponseSchema(z.object({ item: aiApiKeySchema, key: z.string() })),
        },
      },
    },
    ...ErrorResponses,
  },
});

const deleteApiKeyRoute = createRoute({
  method: 'delete',
  path: '/api/ai/api-keys/{id}',
  tags: ['AI'],
  summary: '撤销 MCP API Key',
  security: [{ Bearer: [] }],
  middleware: [requirePermission(Permissions.AI_MANAGE)] as const,
  request: { params: aiIdParamSchema },
  responses: {
    200: {
      description: '撤销成功',
      content: {
        'application/json': { schema: apiResponseSchema(z.object({ id: z.number() })) },
      },
    },
    ...ErrorResponses,
  },
});

export function registerAiRoutes(app: App): void {
  app.openapi(providersRoute, async (c) => {
    return c.json(
      okBody([
        {
          provider: 'deepseek',
          baseUrl: 'https://api.deepseek.com/v1',
          model: 'deepseek-chat',
        },
        { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
        { provider: 'custom', baseUrl: '', model: '' },
      ]),
      200,
    );
  });

  app.openapi(listModelsRoute, async (c) => c.json(okBody(await aiModelService.list()), 200));
  app.openapi(createModelRoute, async (c) => {
    const operator = c.get('user');
    return c.json(
      okBody(await aiModelService.create(c.req.valid('json'), operator.id), '模型已创建'),
      200,
    );
  });
  app.openapi(updateModelRoute, async (c) => {
    return c.json(
      okBody(
        await aiModelService.update(Number(c.req.valid('param').id), c.req.valid('json')),
        '模型已更新',
      ),
      200,
    );
  });
  app.openapi(deleteModelRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await aiModelService.remove(id);
    return c.json(okBody({ id }, '模型已删除'), 200);
  });

  app.openapi(listAgentsRoute, async (c) => c.json(okBody(await aiAgentService.list()), 200));
  app.openapi(createAgentRoute, async (c) => {
    const operator = c.get('user');
    return c.json(
      okBody(await aiAgentService.create(c.req.valid('json'), operator.id), 'Agent 已创建'),
      200,
    );
  });
  app.openapi(updateAgentRoute, async (c) => {
    return c.json(
      okBody(
        await aiAgentService.update(Number(c.req.valid('param').id), c.req.valid('json')),
        'Agent 已更新',
      ),
      200,
    );
  });
  app.openapi(deleteAgentRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await aiAgentService.remove(id);
    return c.json(okBody({ id }, 'Agent 已删除'), 200);
  });

  app.openapi(toolsRoute, async (c) => c.json(okBody(listBuiltinTools()), 200));

  app.openapi(listKnowledgeBasesRoute, async (c) =>
    c.json(okBody(await aiKnowledgeService.list()), 200),
  );
  app.openapi(createKnowledgeBaseRoute, async (c) => {
    const operator = c.get('user');
    return c.json(
      okBody(await aiKnowledgeService.create(c.req.valid('json'), operator.id), '知识库已创建'),
      200,
    );
  });
  app.openapi(deleteKnowledgeBaseRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await aiKnowledgeService.remove(id);
    return c.json(okBody({ id }, '知识库已删除'), 200);
  });
  app.openapi(listDocumentsRoute, async (c) => {
    return c.json(
      okBody(await aiKnowledgeService.listDocuments(Number(c.req.valid('param').id))),
      200,
    );
  });
  app.openapi(addDocumentRoute, async (c) => {
    const operator = c.get('user');
    return c.json(
      okBody(
        await aiKnowledgeService.addDocument(
          Number(c.req.valid('param').id),
          c.req.valid('json'),
          operator.id,
        ),
        '文档已添加并完成索引',
      ),
      200,
    );
  });
  app.openapi(deleteDocumentRoute, async (c) => {
    const { id, documentId } = c.req.valid('param');
    await aiKnowledgeService.removeDocument(Number(id), Number(documentId));
    return c.json(okBody({ id: Number(documentId) }, '文档已删除'), 200);
  });
  app.openapi(searchKnowledgeRoute, async (c) => {
    const { id } = c.req.valid('param');
    const { query, topK } = c.req.valid('json');
    return c.json(okBody(await aiKnowledgeService.search(Number(id), query, topK)), 200);
  });

  app.openapi(listMcpServersRoute, async (c) => c.json(okBody(await aiMcpService.list()), 200));
  app.openapi(createMcpServerRoute, async (c) => {
    const operator = c.get('user');
    return c.json(
      okBody(await aiMcpService.create(c.req.valid('json'), operator.id), 'MCP 服务器已创建'),
      200,
    );
  });
  app.openapi(updateMcpServerRoute, async (c) => {
    return c.json(
      okBody(
        await aiMcpService.update(Number(c.req.valid('param').id), c.req.valid('json')),
        'MCP 服务器已更新',
      ),
      200,
    );
  });
  app.openapi(deleteMcpServerRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await aiMcpService.remove(id);
    return c.json(okBody({ id }, 'MCP 服务器已删除'), 200);
  });
  app.openapi(mcpToolsRoute, async (c) => {
    return c.json(okBody(await aiMcpService.listTools(Number(c.req.valid('param').id))), 200);
  });

  app.openapi(listConversationsRoute, async (c) => {
    const user = c.get('user');
    return c.json(okBody(await aiChatService.listConversations(user)), 200);
  });
  app.openapi(createConversationRoute, async (c) => {
    const user = c.get('user');
    return c.json(
      okBody(await aiChatService.createConversation(user, c.req.valid('json')), '对话已创建'),
      200,
    );
  });
  app.openapi(deleteConversationRoute, async (c) => {
    const user = c.get('user');
    const id = Number(c.req.valid('param').id);
    await aiChatService.removeConversation(user, id);
    return c.json(okBody({ id }, '对话已删除'), 200);
  });
  app.openapi(messagesRoute, async (c) => {
    const user = c.get('user');
    return c.json(
      okBody(await aiChatService.listMessages(user, Number(c.req.valid('param').id))),
      200,
    );
  });
  app.openapi(chatRoute, async (c) => {
    const user = c.get('user');
    return c.json(
      okBody(
        await aiChatService.chat(
          user,
          Number(c.req.valid('param').id),
          c.req.valid('json').content,
        ),
      ),
      200,
    );
  });
  app.openapi(pendingApprovalRoute, async (c) => {
    const user = c.get('user');
    return c.json(
      okBody(await aiChatService.pendingApproval(user, Number(c.req.valid('param').id))),
      200,
    );
  });
  app.openapi(decideApprovalRoute, async (c) => {
    const user = c.get('user');
    return c.json(
      okBody(
        await aiChatService.decideApproval(
          user,
          Number(c.req.valid('param').id),
          c.req.valid('json').decision,
        ),
      ),
      200,
    );
  });
  app.openapi(auditRoute, async (c) => {
    return c.json(okBody(await aiChatService.listAudit(c.req.valid('query'))), 200);
  });

  app.openapi(listSkillsRoute, async (c) => c.json(okBody(await aiSkillService.list()), 200));
  app.openapi(createSkillRoute, async (c) => {
    const operator = c.get('user');
    return c.json(
      okBody(await aiSkillService.create(c.req.valid('json'), operator.id), 'Skill 已创建'),
      200,
    );
  });
  app.openapi(updateSkillRoute, async (c) => {
    return c.json(
      okBody(
        await aiSkillService.update(Number(c.req.valid('param').id), c.req.valid('json')),
        'Skill 已更新',
      ),
      200,
    );
  });
  app.openapi(deleteSkillRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await aiSkillService.remove(id);
    return c.json(okBody({ id }, 'Skill 已删除'), 200);
  });

  app.openapi(listApiKeysRoute, async (c) => c.json(okBody(await aiApiKeyService.list()), 200));
  app.openapi(createApiKeyRoute, async (c) => {
    const operator = c.get('user');
    return c.json(
      okBody(await aiApiKeyService.create(c.req.valid('json'), operator.id), 'API Key 已创建'),
      200,
    );
  });
  app.openapi(deleteApiKeyRoute, async (c) => {
    const id = Number(c.req.valid('param').id);
    await aiApiKeyService.remove(id);
    return c.json(okBody({ id }, 'API Key 已撤销'), 200);
  });

  // 对外 MCP Streamable HTTP 服务：使用 API Key，而不是控制台 JWT
  app.all('/api/mcp', async (c) => {
    const authorization = c.req.header('authorization') ?? '';
    const key = authorization.toLowerCase().startsWith('bearer ')
      ? authorization.slice(7).trim()
      : (c.req.header('x-api-key') ?? '').trim();
    const auth = await aiApiKeyService.authenticate(key);
    if (!auth) {
      return c.json({ code: 4010, message: 'API Key 无效或已过期', data: null }, 401);
    }
    return aiMcpServerService.handleRequest(c.req.raw, auth);
  });
}
