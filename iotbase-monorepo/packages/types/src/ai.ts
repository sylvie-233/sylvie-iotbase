export type AiProvider = 'deepseek' | 'openai' | 'custom';
export type AiRiskLevel = 'read' | 'write' | 'danger';
export type AiMcpTransport = 'sse' | 'http';

export interface AiModelItem {
  id: number;
  name: string;
  provider: AiProvider;
  baseUrl: string;
  model: string;
  /** 脱敏后的密钥，仅在创建时可获得明文 */
  apiKeyMasked: string | null;
  temperature: number;
  maxTokens: number;
  enabled: boolean;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiModelInput {
  name: string;
  provider: AiProvider;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  temperature?: number;
  maxTokens?: number;
  enabled?: boolean;
  isDefault?: boolean;
}

export interface AiSkillItem {
  id: number;
  name: string;
  category: string | null;
  description: string | null;
  prompt: string;
  toolKeys: string[];
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiSkillInput {
  name: string;
  category?: string | null;
  description?: string | null;
  prompt: string;
  toolKeys?: string[];
  enabled?: boolean;
}

export interface AiAgentItem {
  id: number;
  name: string;
  description: string | null;
  systemPrompt: string;
  modelId: number;
  modelName: string | null;
  toolKeys: string[];
  skillIds: number[];
  mcpServerIds: number[];
  knowledgeBaseId: number | null;
  knowledgeBaseName: string | null;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiAgentInput {
  name: string;
  description?: string | null;
  systemPrompt?: string;
  modelId: number;
  toolKeys?: string[];
  skillIds?: number[];
  mcpServerIds?: number[];
  knowledgeBaseId?: number | null;
  enabled?: boolean;
}

export interface AiKnowledgeBaseItem {
  id: number;
  name: string;
  description: string | null;
  documentCount: number;
  chunkCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiDocumentItem {
  id: number;
  knowledgeBaseId: number;
  title: string;
  chunkCount: number;
  createdAt: string;
}

export interface AiToolInfo {
  key: string;
  name: string;
  description: string;
  risk: AiRiskLevel;
  permission: string | null;
}

export interface AiMcpServerItem {
  id: number;
  name: string;
  transport: AiMcpTransport;
  url: string;
  apiKeyMasked: string | null;
  headers: Record<string, string>;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AiMcpServerInput {
  name: string;
  transport: AiMcpTransport;
  url: string;
  apiKey?: string;
  headers?: Record<string, string>;
  enabled?: boolean;
}

export interface AiApiKeyItem {
  id: number;
  name: string;
  keyPrefix: string;
  scopes: string[];
  enabled: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface AiApiKeyCreateInput {
  name: string;
  scopes?: string[];
  expiresInDays?: number;
}

export interface AiMcpToolInfo {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export type AiConversationStatus = 'active' | 'waiting_approval' | 'archived';

export interface AiConversationItem {
  id: number;
  title: string;
  agentId: number | null;
  agentName: string | null;
  status: AiConversationStatus;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiCitation {
  documentId: number;
  title: string;
  content: string;
  score: number;
}

export interface AiToolCallInfo {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  status: 'pending' | 'success' | 'failed' | 'skipped';
  result?: unknown;
  error?: string;
}

export interface AiMessageItem {
  id: number;
  conversationId: number;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string | null;
  toolCalls: AiToolCallInfo[] | null;
  citations: AiCitation[] | null;
  createdAt: string;
}

export interface AiApprovalItem {
  id: number;
  conversationId: number;
  summary: string;
  toolCalls: Array<{
    id: string;
    name: string;
    arguments: Record<string, unknown>;
    risk: AiRiskLevel;
  }>;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface AiChatResult {
  status: 'completed' | 'approval_required';
  message?: AiMessageItem;
  approval?: AiApprovalItem;
  messages?: AiMessageItem[];
}

export interface AiAuditItem {
  id: number;
  userId: number | null;
  username: string | null;
  action: string;
  conversationId: number | null;
  toolKey: string | null;
  args: unknown;
  status: string;
  error: string | null;
  durationMs: number | null;
  createdAt: string;
}
