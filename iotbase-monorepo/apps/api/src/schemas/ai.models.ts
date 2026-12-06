import { z } from '@hono/zod-openapi';
import { apiResponseSchema } from '../utils/response.js';

export const aiModelSchema = z.object({
  id: z.number(),
  name: z.string(),
  provider: z.enum(['deepseek', 'openai', 'custom']),
  baseUrl: z.string(),
  model: z.string(),
  apiKeyMasked: z.string().nullable(),
  temperature: z.number(),
  maxTokens: z.number(),
  enabled: z.boolean(),
  isDefault: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const aiAgentSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  systemPrompt: z.string(),
  modelId: z.number(),
  modelName: z.string().nullable(),
  toolKeys: z.array(z.string()),
  skillIds: z.array(z.number()),
  mcpServerIds: z.array(z.number()),
  knowledgeBaseId: z.number().nullable(),
  knowledgeBaseName: z.string().nullable(),
  enabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const aiKnowledgeBaseSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullable(),
  documentCount: z.number(),
  chunkCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const aiDocumentSchema = z.object({
  id: z.number(),
  knowledgeBaseId: z.number(),
  title: z.string(),
  chunkCount: z.number(),
  createdAt: z.string(),
});

export const aiCitationSchema = z.object({
  documentId: z.number(),
  title: z.string(),
  content: z.string(),
  score: z.number(),
});

export const aiToolSchema = z.object({
  key: z.string(),
  name: z.string(),
  description: z.string(),
  risk: z.enum(['read', 'write', 'danger']),
  permission: z.string().nullable(),
});

export const aiMcpServerSchema = z.object({
  id: z.number(),
  name: z.string(),
  transport: z.enum(['sse', 'http']),
  url: z.string(),
  apiKeyMasked: z.string().nullable(),
  headers: z.record(z.string()),
  enabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const aiMcpToolSchema = z.object({
  name: z.string(),
  description: z.string(),
  inputSchema: z.record(z.unknown()),
});

export const aiConversationSchema = z.object({
  id: z.number(),
  title: z.string(),
  agentId: z.number().nullable(),
  agentName: z.string().nullable(),
  status: z.enum(['active', 'waiting_approval', 'archived']),
  messageCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const aiToolCallSchema = z.object({
  id: z.string(),
  name: z.string(),
  arguments: z.record(z.unknown()),
  status: z.enum(['pending', 'success', 'failed', 'skipped']),
  result: z.any().optional(),
  error: z.string().optional(),
});

export const aiMessageSchema = z.object({
  id: z.number(),
  conversationId: z.number(),
  role: z.enum(['user', 'assistant', 'tool', 'system']),
  content: z.string().nullable(),
  toolCalls: z.array(aiToolCallSchema).nullable(),
  citations: z.array(aiCitationSchema).nullable(),
  createdAt: z.string(),
});

export const aiApprovalSchema = z.object({
  id: z.number(),
  conversationId: z.number(),
  summary: z.string(),
  toolCalls: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      arguments: z.record(z.unknown()),
      risk: z.enum(['read', 'write', 'danger']),
    }),
  ),
  status: z.enum(['pending', 'approved', 'rejected']),
  createdAt: z.string(),
});

export const aiChatResultSchema = apiResponseSchema(
  z.object({
    status: z.enum(['completed', 'approval_required']),
    message: aiMessageSchema.optional(),
    approval: aiApprovalSchema.optional(),
    messages: z.array(aiMessageSchema).optional(),
  }),
);

export const aiAuditSchema = z.object({
  id: z.number(),
  userId: z.number().nullable(),
  username: z.string().nullable(),
  action: z.string(),
  conversationId: z.number().nullable(),
  toolKey: z.string().nullable(),
  args: z.any(),
  status: z.string(),
  error: z.string().nullable(),
  durationMs: z.number().nullable(),
  createdAt: z.string(),
});

export const aiSkillSchema = z.object({
  id: z.number(),
  name: z.string(),
  category: z.string().nullable(),
  description: z.string().nullable(),
  prompt: z.string(),
  toolKeys: z.array(z.string()),
  enabled: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const aiApiKeySchema = z.object({
  id: z.number(),
  name: z.string(),
  keyPrefix: z.string(),
  scopes: z.array(z.string()),
  enabled: z.boolean(),
  expiresAt: z.string().nullable(),
  lastUsedAt: z.string().nullable(),
  createdAt: z.string(),
});
