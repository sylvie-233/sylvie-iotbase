import { z } from '@hono/zod-openapi';

export const aiIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});

export const aiDocumentParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
  documentId: z.string().regex(/^\d+$/, '文档 ID 必须为数字'),
});

export const aiModelInputSchema = z.object({
  name: z.string().min(1, '请输入模型名称').max(64),
  provider: z.enum(['deepseek', 'openai', 'custom']),
  baseUrl: z.string().max(255).optional(),
  model: z.string().max(128).optional(),
  apiKey: z.string().max(512).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().min(64).max(8192).optional(),
  enabled: z.boolean().optional(),
  isDefault: z.boolean().optional(),
});

export const aiModelUpdateSchema = aiModelInputSchema.partial();

export const aiAgentInputSchema = z.object({
  name: z.string().min(1, '请输入 Agent 名称').max(64),
  description: z.string().max(255).nullish(),
  systemPrompt: z.string().max(8000).optional(),
  modelId: z.number().int().positive(),
  toolKeys: z.array(z.string().max(64)).max(100).optional(),
  skillIds: z.array(z.number().int().positive()).max(20).optional(),
  mcpServerIds: z.array(z.number().int().positive()).max(20).optional(),
  knowledgeBaseId: z.number().int().positive().nullish(),
  enabled: z.boolean().optional(),
});

export const aiAgentUpdateSchema = aiAgentInputSchema.partial();

export const aiKnowledgeBaseInputSchema = z.object({
  name: z.string().min(1, '请输入知识库名称').max(64),
  description: z.string().max(255).nullish(),
});

export const aiDocumentInputSchema = z.object({
  title: z.string().min(1, '请输入文档标题').max(128),
  content: z.string().min(1, '文档内容不能为空').max(300_000),
});

export const aiKnowledgeSearchSchema = z.object({
  query: z.string().min(1).max(2000),
  topK: z.number().int().min(1).max(10).optional(),
});

export const aiMcpServerInputSchema = z.object({
  name: z.string().min(1, '请输入 MCP 名称').max(64),
  transport: z.enum(['sse', 'http']),
  url: z.string().url('MCP URL 必须是合法地址').max(512),
  apiKey: z.string().max(512).optional(),
  headers: z.record(z.string()).optional(),
  enabled: z.boolean().optional(),
});

export const aiMcpServerUpdateSchema = aiMcpServerInputSchema.partial();

export const aiConversationInputSchema = z.object({
  agentId: z.number().int().positive().nullish(),
  title: z.string().max(128).optional(),
});

export const aiChatInputSchema = z.object({
  content: z.string().min(1, '请输入消息').max(4000),
});

export const aiApprovalDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
});

export const aiAuditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
});

export const aiSkillInputSchema = z.object({
  name: z.string().min(1, '请输入 Skill 名称').max(64),
  category: z.string().max(64).nullish(),
  description: z.string().max(255).nullish(),
  prompt: z.string().min(1, '请输入 Skill 提示词').max(8000),
  toolKeys: z.array(z.string().max(64)).max(50).optional(),
  enabled: z.boolean().optional(),
});

export const aiSkillUpdateSchema = aiSkillInputSchema.partial();

export const aiApiKeyInputSchema = z.object({
  name: z.string().min(1, '请输入 API Key 名称').max(64),
  scopes: z.array(z.string().max(64)).max(50).optional(),
  expiresInDays: z.number().int().min(0).max(365).optional(),
});
