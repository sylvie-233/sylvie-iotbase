import type { AiSkillInput, AiSkillItem } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlDeleteAiSkill,
  sqlInsertAiSkill,
  sqlSelectAiSkillById,
  sqlSelectAiSkills,
  sqlUpdateAiSkill,
  type AiSkillRow,
} from '../sql/ai.sql.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';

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

function toItem(row: AiSkillRow): AiSkillItem {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    prompt: row.prompt,
    toolKeys: parseJson<string[]>(row.tool_keys, []),
    enabled: Boolean(row.enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

class AiSkillService {
  async list(): Promise<AiSkillItem[]> {
    const rows = await db.rows<AiSkillRow>(sqlSelectAiSkills().sql);
    return rows.map(toItem);
  }

  async get(id: number): Promise<AiSkillItem> {
    const row = await db.first<AiSkillRow>(...toArgs(sqlSelectAiSkillById(id)));
    if (!row) throw notFound('Skill 不存在');
    return toItem(row);
  }

  async getMany(ids: number[]): Promise<AiSkillItem[]> {
    if (ids.length === 0) return [];
    const skills = await Promise.all(ids.map((id) => this.get(id).catch(() => null)));
    return skills.filter((item): item is AiSkillItem => item !== null && item.enabled);
  }

  async create(input: AiSkillInput, operatorId: number): Promise<AiSkillItem> {
    if (!input.name.trim()) throw badRequest('请输入 Skill 名称');
    if (!input.prompt.trim()) throw badRequest('请输入 Skill 提示词');
    const at = nowDateTime();
    const fragment = sqlInsertAiSkill({
      name: input.name.trim(),
      category: input.category?.trim().slice(0, 64) || null,
      description: input.description?.slice(0, 255) ?? null,
      prompt: input.prompt.trim(),
      toolKeys: input.toolKeys ?? [],
      enabled: input.enabled === false ? 0 : 1,
      createdBy: operatorId,
      at,
    });
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.get(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw conflict('Skill 名称已存在');
      throw error;
    }
  }

  async update(id: number, input: Partial<AiSkillInput>): Promise<AiSkillItem> {
    await this.get(id);
    const fragment = sqlUpdateAiSkill(
      id,
      {
        name: input.name?.trim(),
        category: input.category === undefined ? undefined : input.category,
        description: input.description,
        prompt: input.prompt?.trim(),
        toolKeys: input.toolKeys,
        enabled: input.enabled === undefined ? undefined : input.enabled ? 1 : 0,
      },
      nowDateTime(),
    );
    try {
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw conflict('Skill 名称已存在');
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    const fragment = sqlDeleteAiSkill(id);
    await db.execute(fragment.sql, fragment.params);
  }
}

export const aiSkillService = new AiSkillService();
