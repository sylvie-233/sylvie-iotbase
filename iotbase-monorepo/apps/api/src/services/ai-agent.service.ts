import type { AiAgentInput, AiAgentItem } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlDeleteAiAgent,
  sqlInsertAiAgent,
  sqlSelectAiAgentById,
  sqlSelectAiAgents,
  sqlUpdateAiAgent,
  type AiAgentRow,
} from '../sql/ai.sql.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { aiKnowledgeService } from './ai-knowledge.service.js';
import { aiSkillService } from './ai-skill.service.js';
import { aiModelService } from './ai-model.service.js';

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

function toItem(row: AiAgentRow): AiAgentItem {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    systemPrompt: row.system_prompt,
    modelId: row.model_id,
    modelName: row.model_name ?? null,
    toolKeys: parseJson<string[]>(row.tool_keys, []),
    skillIds: parseJson<number[]>(row.skill_ids, []),
    mcpServerIds: parseJson<number[]>(row.mcp_server_ids, []),
    knowledgeBaseId: row.knowledge_base_id,
    knowledgeBaseName: row.knowledge_base_name ?? null,
    enabled: Boolean(row.enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

class AiAgentService {
  async list(): Promise<AiAgentItem[]> {
    const rows = await db.rows<AiAgentRow>(sqlSelectAiAgents().sql);
    return rows.map(toItem);
  }

  async get(id: number): Promise<AiAgentItem> {
    const row = await db.first<AiAgentRow>(...toArgs(sqlSelectAiAgentById(id)));
    if (!row) throw notFound('Agent 不存在');
    return toItem(row);
  }

  async create(input: AiAgentInput, operatorId: number): Promise<AiAgentItem> {
    const name = input.name.trim();
    if (!name) throw badRequest('请输入 Agent 名称');
    await aiModelService.get(input.modelId);
    if (input.knowledgeBaseId) await aiKnowledgeService.get(input.knowledgeBaseId);
    if (input.skillIds?.length)
      await Promise.all(input.skillIds.map((id) => aiSkillService.get(id)));
    const at = nowDateTime();
    const fragment = sqlInsertAiAgent({
      name,
      description: input.description?.slice(0, 255) ?? null,
      systemPrompt:
        input.systemPrompt?.trim() ||
        '你是 IoTBase 物联网平台助手，帮助用户查询设备、遥测、告警并执行授权操作。回答简洁准确。',
      modelId: input.modelId,
      toolKeys: input.toolKeys ?? [],
      skillIds: input.skillIds ?? [],
      mcpServerIds: input.mcpServerIds ?? [],
      knowledgeBaseId: input.knowledgeBaseId ?? null,
      enabled: input.enabled === false ? 0 : 1,
      createdBy: operatorId,
      at,
    });
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.get(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw conflict('Agent 名称已存在');
      throw error;
    }
  }

  async update(id: number, input: Partial<AiAgentInput>): Promise<AiAgentItem> {
    await this.get(id);
    if (input.modelId) await aiModelService.get(input.modelId);
    if (input.knowledgeBaseId) await aiKnowledgeService.get(input.knowledgeBaseId);
    if (input.skillIds?.length)
      await Promise.all(input.skillIds.map((id) => aiSkillService.get(id)));
    const fragment = sqlUpdateAiAgent(
      id,
      {
        name: input.name?.trim(),
        description: input.description,
        systemPrompt: input.systemPrompt?.trim(),
        modelId: input.modelId,
        toolKeys: input.toolKeys,
        skillIds: input.skillIds,
        mcpServerIds: input.mcpServerIds,
        knowledgeBaseId: input.knowledgeBaseId,
        enabled: input.enabled === undefined ? undefined : input.enabled ? 1 : 0,
      },
      nowDateTime(),
    );
    try {
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw conflict('Agent 名称已存在');
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    const fragment = sqlDeleteAiAgent(id);
    await db.execute(fragment.sql, fragment.params);
  }
}

export const aiAgentService = new AiAgentService();
