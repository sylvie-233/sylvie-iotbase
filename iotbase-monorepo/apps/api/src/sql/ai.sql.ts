import type { SqlFragment } from '@iotbase/db';

export interface AiModelRow {
  id: number;
  name: string;
  provider: 'deepseek' | 'openai' | 'custom';
  base_url: string;
  model: string;
  api_key_encrypted: string | null;
  temperature: number;
  max_tokens: number;
  enabled: number;
  is_default: number;
  created_at: string;
  updated_at: string;
}

export function sqlSelectAiModels(): SqlFragment {
  return {
    sql: `SELECT * FROM iot_ai_model ORDER BY is_default DESC, updated_at DESC`,
    params: [],
  };
}

export function sqlSelectAiModelById(id: number): SqlFragment {
  return { sql: 'SELECT * FROM iot_ai_model WHERE id = ? LIMIT 1', params: [id] };
}

export function sqlSelectDefaultAiModel(): SqlFragment {
  return {
    sql: `SELECT * FROM iot_ai_model WHERE enabled = 1 ORDER BY is_default DESC, id ASC LIMIT 1`,
    params: [],
  };
}

export function sqlInsertAiModel(input: {
  name: string;
  provider: string;
  baseUrl: string;
  model: string;
  apiKeyEncrypted: string | null;
  temperature: number;
  maxTokens: number;
  enabled: number;
  isDefault: number;
  createdBy: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_model
            (name, provider, base_url, model, api_key_encrypted, temperature, max_tokens,
             enabled, is_default, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.name,
      input.provider,
      input.baseUrl,
      input.model,
      input.apiKeyEncrypted,
      input.temperature,
      input.maxTokens,
      input.enabled,
      input.isDefault,
      input.createdBy,
      input.at,
      input.at,
    ],
  };
}

export function sqlUpdateAiModel(
  id: number,
  input: {
    name?: string;
    provider?: string;
    baseUrl?: string;
    model?: string;
    apiKeyEncrypted?: string | null;
    temperature?: number;
    maxTokens?: number;
    enabled?: number;
    isDefault?: number;
  },
  at: string,
): SqlFragment {
  const sets = ['updated_at = ?'];
  const params: unknown[] = [at];
  const mapping: Array<[keyof typeof input, string]> = [
    ['name', 'name'],
    ['provider', 'provider'],
    ['baseUrl', 'base_url'],
    ['model', 'model'],
    ['apiKeyEncrypted', 'api_key_encrypted'],
    ['temperature', 'temperature'],
    ['maxTokens', 'max_tokens'],
    ['enabled', 'enabled'],
    ['isDefault', 'is_default'],
  ];
  for (const [key, column] of mapping) {
    if (input[key] !== undefined) {
      sets.push(`${column} = ?`);
      params.push(input[key]);
    }
  }
  params.push(id);
  return { sql: `UPDATE iot_ai_model SET ${sets.join(', ')} WHERE id = ?`, params };
}

export function sqlClearAiModelDefault(exceptId?: number): SqlFragment {
  return exceptId
    ? { sql: 'UPDATE iot_ai_model SET is_default = 0 WHERE id <> ?', params: [exceptId] }
    : { sql: 'UPDATE iot_ai_model SET is_default = 0', params: [] };
}

export function sqlDeleteAiModel(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_model WHERE id = ?', params: [id] };
}

export interface AiAgentRow {
  id: number;
  name: string;
  description: string | null;
  system_prompt: string;
  model_id: number;
  model_name?: string | null;
  tool_keys: unknown;
  skill_ids: unknown;
  mcp_server_ids: unknown;
  knowledge_base_id: number | null;
  knowledge_base_name?: string | null;
  enabled: number;
  created_at: string;
  updated_at: string;
}

const AGENT_COLUMNS = `a.*, m.name AS model_name, k.name AS knowledge_base_name`;

export function sqlSelectAiAgents(): SqlFragment {
  return {
    sql: `SELECT ${AGENT_COLUMNS} FROM iot_ai_agent a
          LEFT JOIN iot_ai_model m ON m.id = a.model_id
          LEFT JOIN iot_ai_knowledge_base k ON k.id = a.knowledge_base_id
          ORDER BY a.updated_at DESC`,
    params: [],
  };
}

export function sqlSelectAiAgentById(id: number): SqlFragment {
  return {
    sql: `SELECT ${AGENT_COLUMNS} FROM iot_ai_agent a
          LEFT JOIN iot_ai_model m ON m.id = a.model_id
          LEFT JOIN iot_ai_knowledge_base k ON k.id = a.knowledge_base_id
          WHERE a.id = ? LIMIT 1`,
    params: [id],
  };
}

export function sqlInsertAiAgent(input: {
  name: string;
  description: string | null;
  systemPrompt: string;
  modelId: number;
  toolKeys: string[];
  skillIds: number[];
  mcpServerIds: number[];
  knowledgeBaseId: number | null;
  enabled: number;
  createdBy: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_agent
            (name, description, system_prompt, model_id, tool_keys, skill_ids, mcp_server_ids,
             knowledge_base_id, enabled, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.name,
      input.description,
      input.systemPrompt,
      input.modelId,
      JSON.stringify(input.toolKeys),
      JSON.stringify(input.skillIds),
      JSON.stringify(input.mcpServerIds),
      input.knowledgeBaseId,
      input.enabled,
      input.createdBy,
      input.at,
      input.at,
    ],
  };
}

export function sqlUpdateAiAgent(
  id: number,
  input: {
    name?: string;
    description?: string | null;
    systemPrompt?: string;
    modelId?: number;
    toolKeys?: string[];
    skillIds?: number[];
    mcpServerIds?: number[];
    knowledgeBaseId?: number | null;
    enabled?: number;
  },
  at: string,
): SqlFragment {
  const sets = ['updated_at = ?'];
  const params: unknown[] = [at];
  const mapping: Array<[keyof typeof input, string]> = [
    ['name', 'name'],
    ['description', 'description'],
    ['systemPrompt', 'system_prompt'],
    ['modelId', 'model_id'],
    ['knowledgeBaseId', 'knowledge_base_id'],
    ['enabled', 'enabled'],
  ];
  for (const [key, column] of mapping) {
    if (input[key] !== undefined) {
      sets.push(`${column} = ?`);
      params.push(input[key]);
    }
  }
  if (input.toolKeys !== undefined) {
    sets.push('tool_keys = ?');
    params.push(JSON.stringify(input.toolKeys));
  }
  if (input.skillIds !== undefined) {
    sets.push('skill_ids = ?');
    params.push(JSON.stringify(input.skillIds));
  }
  if (input.mcpServerIds !== undefined) {
    sets.push('mcp_server_ids = ?');
    params.push(JSON.stringify(input.mcpServerIds));
  }
  params.push(id);
  return { sql: `UPDATE iot_ai_agent SET ${sets.join(', ')} WHERE id = ?`, params };
}

export function sqlDeleteAiAgent(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_agent WHERE id = ?', params: [id] };
}

export interface AiKnowledgeBaseRow {
  id: number;
  name: string;
  description: string | null;
  document_count: number;
  chunk_count: number;
  created_at: string;
  updated_at: string;
}

export interface AiDocumentRow {
  id: number;
  knowledge_base_id: number;
  title: string;
  content: string;
  chunk_count: number;
  created_at: string;
}

export interface AiChunkRow {
  id: number;
  knowledge_base_id: number;
  document_id: number;
  idx: number;
  content: string;
  tokens: unknown;
}

export function sqlSelectKnowledgeBases(): SqlFragment {
  return {
    sql: 'SELECT * FROM iot_ai_knowledge_base ORDER BY updated_at DESC',
    params: [],
  };
}

export function sqlSelectKnowledgeBaseById(id: number): SqlFragment {
  return { sql: 'SELECT * FROM iot_ai_knowledge_base WHERE id = ? LIMIT 1', params: [id] };
}

export function sqlInsertKnowledgeBase(input: {
  name: string;
  description: string | null;
  createdBy: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_knowledge_base (name, description, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?)`,
    params: [input.name, input.description, input.createdBy, input.at, input.at],
  };
}

export function sqlDeleteKnowledgeBase(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_knowledge_base WHERE id = ?', params: [id] };
}

export function sqlSelectAiDocuments(kbId: number): SqlFragment {
  return {
    sql: `SELECT id, knowledge_base_id, title, content, chunk_count, created_at
          FROM iot_ai_document WHERE knowledge_base_id = ? ORDER BY created_at DESC`,
    params: [kbId],
  };
}

export function sqlSelectAiDocumentById(id: number): SqlFragment {
  return { sql: 'SELECT * FROM iot_ai_document WHERE id = ? LIMIT 1', params: [id] };
}

export function sqlInsertAiDocument(input: {
  kbId: number;
  title: string;
  content: string;
  chunkCount: number;
  createdBy: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_document
            (knowledge_base_id, title, content, chunk_count, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?)`,
    params: [input.kbId, input.title, input.content, input.chunkCount, input.createdBy, input.at],
  };
}

export function sqlDeleteAiDocument(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_document WHERE id = ?', params: [id] };
}

export function sqlInsertAiChunks(
  chunks: Array<{
    kbId: number;
    documentId: number;
    idx: number;
    content: string;
    tokens: string[];
  }>,
  at: string,
): SqlFragment {
  const placeholders = chunks.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
  const params: unknown[] = [];
  for (const chunk of chunks) {
    params.push(
      chunk.kbId,
      chunk.documentId,
      chunk.idx,
      chunk.content,
      JSON.stringify(chunk.tokens),
      at,
    );
  }
  return {
    sql: `INSERT INTO iot_ai_chunk
            (knowledge_base_id, document_id, idx, content, tokens, created_at)
          VALUES ${placeholders}`,
    params,
  };
}

export function sqlSelectAiChunks(kbId: number): SqlFragment {
  return {
    sql: `SELECT id, knowledge_base_id, document_id, idx, content, tokens
          FROM iot_ai_chunk WHERE knowledge_base_id = ? ORDER BY id ASC`,
    params: [kbId],
  };
}

export function sqlDeleteAiChunksByDocument(documentId: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_chunk WHERE document_id = ?', params: [documentId] };
}

export function sqlDeleteAiChunksByKb(kbId: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_chunk WHERE knowledge_base_id = ?', params: [kbId] };
}

export function sqlRefreshKnowledgeCounts(kbId: number): SqlFragment {
  return {
    sql: `UPDATE iot_ai_knowledge_base k SET
            document_count = (SELECT COUNT(*) FROM iot_ai_document d WHERE d.knowledge_base_id = k.id),
            chunk_count = (SELECT COUNT(*) FROM iot_ai_chunk c WHERE c.knowledge_base_id = k.id),
            updated_at = NOW()
          WHERE k.id = ?`,
    params: [kbId],
  };
}

export interface AiConversationRow {
  id: number;
  user_id: number;
  agent_id: number | null;
  agent_name?: string | null;
  title: string;
  status: 'active' | 'waiting_approval' | 'archived';
  message_count?: number;
  created_at: string;
  updated_at: string;
}

const CONVERSATION_COLUMNS = `c.*, a.name AS agent_name,
  (SELECT COUNT(*) FROM iot_ai_message m WHERE m.conversation_id = c.id) AS message_count`;

export function sqlSelectConversations(userId: number, limit = 100): SqlFragment {
  return {
    sql: `SELECT ${CONVERSATION_COLUMNS} FROM iot_ai_conversation c
          LEFT JOIN iot_ai_agent a ON a.id = c.agent_id
          WHERE c.user_id = ? ORDER BY c.updated_at DESC LIMIT ?`,
    params: [userId, limit],
  };
}

export function sqlSelectConversationById(id: number): SqlFragment {
  return {
    sql: `SELECT ${CONVERSATION_COLUMNS} FROM iot_ai_conversation c
          LEFT JOIN iot_ai_agent a ON a.id = c.agent_id
          WHERE c.id = ? LIMIT 1`,
    params: [id],
  };
}

export function sqlInsertConversation(input: {
  userId: number;
  agentId: number | null;
  title: string;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_conversation (user_id, agent_id, title, status, created_at, updated_at)
          VALUES (?, ?, ?, 'active', ?, ?)`,
    params: [input.userId, input.agentId, input.title, input.at, input.at],
  };
}

export function sqlUpdateConversation(
  id: number,
  input: { title?: string; status?: string; agentId?: number | null },
  at: string,
): SqlFragment {
  const sets = ['updated_at = ?'];
  const params: unknown[] = [at];
  if (input.title !== undefined) {
    sets.push('title = ?');
    params.push(input.title);
  }
  if (input.status !== undefined) {
    sets.push('status = ?');
    params.push(input.status);
  }
  if (input.agentId !== undefined) {
    sets.push('agent_id = ?');
    params.push(input.agentId);
  }
  params.push(id);
  return { sql: `UPDATE iot_ai_conversation SET ${sets.join(', ')} WHERE id = ?`, params };
}

export function sqlDeleteConversation(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_conversation WHERE id = ?', params: [id] };
}

export interface AiMessageRow {
  id: number;
  conversation_id: number;
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls: unknown;
  citations: unknown;
  tool_call_id: string | null;
  tool_name: string | null;
  created_at: string;
}

export function sqlSelectMessages(conversationId: number, limit = 100): SqlFragment {
  return {
    sql: `SELECT * FROM iot_ai_message WHERE conversation_id = ? ORDER BY id ASC LIMIT ?`,
    params: [conversationId, limit],
  };
}

export function sqlSelectRecentMessages(conversationId: number, limit = 30): SqlFragment {
  return {
    sql: `SELECT * FROM (
            SELECT * FROM iot_ai_message WHERE conversation_id = ? ORDER BY id DESC LIMIT ?
          ) t ORDER BY id ASC`,
    params: [conversationId, limit],
  };
}

export function sqlInsertMessage(input: {
  conversationId: number;
  role: string;
  content: string | null;
  toolCalls: unknown;
  citations: unknown;
  toolCallId?: string | null;
  toolName?: string | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_message
            (conversation_id, role, content, tool_calls, citations, tool_call_id, tool_name, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.conversationId,
      input.role,
      input.content,
      input.toolCalls === null ? null : JSON.stringify(input.toolCalls),
      input.citations === null ? null : JSON.stringify(input.citations),
      input.toolCallId ?? null,
      input.toolName ?? null,
      input.at,
    ],
  };
}

export function sqlSelectMessageById(id: number): SqlFragment {
  return { sql: 'SELECT * FROM iot_ai_message WHERE id = ? LIMIT 1', params: [id] };
}

export interface AiApprovalRow {
  id: number;
  conversation_id: number;
  message_id: number | null;
  summary: string;
  tool_calls: unknown;
  status: 'pending' | 'approved' | 'rejected';
  requested_by: number | null;
  decided_by: number | null;
  decided_at: string | null;
  created_at: string;
}

export function sqlSelectPendingApproval(conversationId: number): SqlFragment {
  return {
    sql: `SELECT * FROM iot_ai_approval WHERE conversation_id = ? AND status = 'pending'
          ORDER BY id DESC LIMIT 1`,
    params: [conversationId],
  };
}

export function sqlSelectApprovalById(id: number): SqlFragment {
  return { sql: 'SELECT * FROM iot_ai_approval WHERE id = ? LIMIT 1', params: [id] };
}

export function sqlInsertApproval(input: {
  conversationId: number;
  messageId: number | null;
  summary: string;
  toolCalls: unknown;
  requestedBy: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_approval
            (conversation_id, message_id, summary, tool_calls, status, requested_by, created_at)
          VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
    params: [
      input.conversationId,
      input.messageId,
      input.summary,
      JSON.stringify(input.toolCalls),
      input.requestedBy,
      input.at,
    ],
  };
}

export function sqlUpdateApproval(
  id: number,
  status: 'approved' | 'rejected',
  decidedBy: number,
  at: string,
): SqlFragment {
  return {
    sql: `UPDATE iot_ai_approval SET status = ?, decided_by = ?, decided_at = ? WHERE id = ?`,
    params: [status, decidedBy, at, id],
  };
}

export interface AiMcpServerRow {
  id: number;
  name: string;
  transport: 'sse' | 'http';
  url: string;
  api_key_encrypted: string | null;
  headers: unknown;
  enabled: number;
  created_at: string;
  updated_at: string;
}

export function sqlSelectMcpServers(): SqlFragment {
  return { sql: 'SELECT * FROM iot_ai_mcp_server ORDER BY updated_at DESC', params: [] };
}

export function sqlSelectMcpServerById(id: number): SqlFragment {
  return { sql: 'SELECT * FROM iot_ai_mcp_server WHERE id = ? LIMIT 1', params: [id] };
}

export function sqlInsertMcpServer(input: {
  name: string;
  transport: string;
  url: string;
  apiKeyEncrypted: string | null;
  headers: Record<string, string>;
  enabled: number;
  createdBy: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_mcp_server
            (name, transport, url, api_key_encrypted, headers, enabled, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.name,
      input.transport,
      input.url,
      input.apiKeyEncrypted,
      JSON.stringify(input.headers),
      input.enabled,
      input.createdBy,
      input.at,
      input.at,
    ],
  };
}

export function sqlUpdateMcpServer(
  id: number,
  input: {
    name?: string;
    transport?: string;
    url?: string;
    apiKeyEncrypted?: string | null;
    headers?: Record<string, string>;
    enabled?: number;
  },
  at: string,
): SqlFragment {
  const sets = ['updated_at = ?'];
  const params: unknown[] = [at];
  const mapping: Array<[keyof typeof input, string]> = [
    ['name', 'name'],
    ['transport', 'transport'],
    ['url', 'url'],
    ['apiKeyEncrypted', 'api_key_encrypted'],
    ['enabled', 'enabled'],
  ];
  for (const [key, column] of mapping) {
    if (input[key] !== undefined) {
      sets.push(`${column} = ?`);
      params.push(input[key]);
    }
  }
  if (input.headers !== undefined) {
    sets.push('headers = ?');
    params.push(JSON.stringify(input.headers));
  }
  params.push(id);
  return { sql: `UPDATE iot_ai_mcp_server SET ${sets.join(', ')} WHERE id = ?`, params };
}

export function sqlDeleteMcpServer(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_mcp_server WHERE id = ?', params: [id] };
}

export interface AiAuditRow {
  id: number;
  user_id: number | null;
  username: string | null;
  action: string;
  conversation_id: number | null;
  tool_key: string | null;
  args: unknown;
  status: string;
  error: string | null;
  duration_ms: number | null;
  created_at: string;
}

export function sqlInsertAiAudit(input: {
  userId: number | null;
  username: string | null;
  action: string;
  conversationId: number | null;
  toolKey: string | null;
  args: unknown;
  status: string;
  error: string | null;
  durationMs: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_audit
            (user_id, username, action, conversation_id, tool_key, args, status, error, duration_ms, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.userId,
      input.username,
      input.action,
      input.conversationId,
      input.toolKey,
      input.args === null ? null : JSON.stringify(input.args),
      input.status,
      input.error,
      input.durationMs,
      input.at,
    ],
  };
}

export function sqlSelectAiAudit(limit: number, offset: number): SqlFragment {
  return {
    sql: 'SELECT * FROM iot_ai_audit ORDER BY id DESC LIMIT ? OFFSET ?',
    params: [limit, offset],
  };
}

export function sqlCountAiAudit(): SqlFragment {
  return { sql: 'SELECT COUNT(*) AS total FROM iot_ai_audit', params: [] };
}

export function sqlUpdateMessageToolCalls(id: number, toolCalls: unknown): SqlFragment {
  return {
    sql: 'UPDATE iot_ai_message SET tool_calls = ? WHERE id = ?',
    params: [toolCalls === null ? null : JSON.stringify(toolCalls), id],
  };
}

export interface AiSkillRow {
  id: number;
  name: string;
  category: string | null;
  description: string | null;
  prompt: string;
  tool_keys: unknown;
  enabled: number;
  created_at: string;
  updated_at: string;
}

export function sqlSelectAiSkills(): SqlFragment {
  return { sql: 'SELECT * FROM iot_ai_skill ORDER BY updated_at DESC', params: [] };
}

export function sqlSelectAiSkillById(id: number): SqlFragment {
  return { sql: 'SELECT * FROM iot_ai_skill WHERE id = ? LIMIT 1', params: [id] };
}

export function sqlInsertAiSkill(input: {
  name: string;
  category: string | null;
  description: string | null;
  prompt: string;
  toolKeys: string[];
  enabled: number;
  createdBy: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_skill
            (name, category, description, prompt, tool_keys, enabled, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.name,
      input.category,
      input.description,
      input.prompt,
      JSON.stringify(input.toolKeys),
      input.enabled,
      input.createdBy,
      input.at,
      input.at,
    ],
  };
}

export function sqlUpdateAiSkill(
  id: number,
  input: {
    name?: string;
    category?: string | null;
    description?: string | null;
    prompt?: string;
    toolKeys?: string[];
    enabled?: number;
  },
  at: string,
): SqlFragment {
  const sets = ['updated_at = ?'];
  const params: unknown[] = [at];
  const mapping: Array<[keyof typeof input, string]> = [
    ['name', 'name'],
    ['category', 'category'],
    ['description', 'description'],
    ['prompt', 'prompt'],
    ['enabled', 'enabled'],
  ];
  for (const [key, column] of mapping) {
    if (input[key] !== undefined) {
      sets.push(`${column} = ?`);
      params.push(input[key]);
    }
  }
  if (input.toolKeys !== undefined) {
    sets.push('tool_keys = ?');
    params.push(JSON.stringify(input.toolKeys));
  }
  params.push(id);
  return { sql: `UPDATE iot_ai_skill SET ${sets.join(', ')} WHERE id = ?`, params };
}

export function sqlDeleteAiSkill(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_skill WHERE id = ?', params: [id] };
}

export interface AiApiKeyRow {
  id: number;
  name: string;
  key_prefix: string;
  key_hash: string;
  scopes: unknown;
  enabled: number;
  expires_at: string | null;
  last_used_at: string | null;
  created_by: number | null;
  created_at: string;
}

export function sqlSelectAiApiKeys(): SqlFragment {
  return {
    sql: `SELECT id, name, key_prefix, scopes, enabled, expires_at, last_used_at, created_at
          FROM iot_ai_api_key ORDER BY created_at DESC`,
    params: [],
  };
}

export function sqlInsertAiApiKey(input: {
  name: string;
  keyPrefix: string;
  keyHash: string;
  scopes: string[];
  enabled: number;
  expiresAt: string | null;
  createdBy: number | null;
  at: string;
}): SqlFragment {
  return {
    sql: `INSERT INTO iot_ai_api_key
            (name, key_prefix, key_hash, scopes, enabled, expires_at, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.name,
      input.keyPrefix,
      input.keyHash,
      JSON.stringify(input.scopes),
      input.enabled,
      input.expiresAt,
      input.createdBy,
      input.at,
    ],
  };
}

export function sqlDeleteAiApiKey(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_ai_api_key WHERE id = ?', params: [id] };
}

export function sqlSelectAiApiKeyByHash(hash: string): SqlFragment {
  return {
    sql: 'SELECT * FROM iot_ai_api_key WHERE key_hash = ? AND enabled = 1 LIMIT 1',
    params: [hash],
  };
}

export function sqlTouchAiApiKey(id: number, at: string): SqlFragment {
  return { sql: 'UPDATE iot_ai_api_key SET last_used_at = ? WHERE id = ?', params: [at, id] };
}
