import type { AiModelInput, AiModelItem, AiProvider } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import { env } from '../config/env.js';
import {
  sqlClearAiModelDefault,
  sqlDeleteAiModel,
  sqlInsertAiModel,
  sqlSelectAiModelById,
  sqlSelectAiModels,
  sqlSelectDefaultAiModel,
  sqlUpdateAiModel,
  type AiModelRow,
} from '../sql/ai.sql.js';
import { decryptSecret, encryptSecret, maskedStoredSecret } from '../utils/secrets.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';

const PROVIDERS: Record<AiProvider, { baseUrl: string; model: string }> = {
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  custom: { baseUrl: '', model: '' },
};

function toItem(row: AiModelRow): AiModelItem {
  return {
    id: row.id,
    name: row.name,
    provider: row.provider,
    baseUrl: row.base_url,
    model: row.model,
    apiKeyMasked: maskedStoredSecret(row.api_key_encrypted),
    temperature: Number(row.temperature),
    maxTokens: Number(row.max_tokens),
    enabled: Boolean(row.enabled),
    isDefault: Boolean(row.is_default),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

class AiModelService {
  private ensured = false;

  /** 首次运行时若有 DEEPSEEK_API_KEY，则引导创建默认模型 */
  private async ensureDefault(): Promise<void> {
    if (this.ensured) return;
    this.ensured = true;
    if (!env.ai.deepseekApiKey) return;
    const existing = await db.first<AiModelRow>(...toArgs(sqlSelectDefaultAiModel()));
    if (existing) return;
    const at = nowDateTime();
    const fragment = sqlInsertAiModel({
      name: 'DeepSeek（环境变量）',
      provider: env.ai.defaultProvider as AiProvider,
      baseUrl: env.ai.defaultBaseUrl,
      model: env.ai.defaultModel,
      apiKeyEncrypted: encryptSecret(env.ai.deepseekApiKey),
      temperature: 0.3,
      maxTokens: 1024,
      enabled: 1,
      isDefault: 1,
      createdBy: null,
      at,
    });
    try {
      await db.execute(fragment.sql, fragment.params);
    } catch {
      // 并发启动时唯一键冲突可忽略
    }
  }

  async list(): Promise<AiModelItem[]> {
    await this.ensureDefault();
    const rows = await db.rows<AiModelRow>(sqlSelectAiModels().sql);
    return rows.map(toItem);
  }

  async get(id: number): Promise<AiModelItem> {
    const row = await db.first<AiModelRow>(...toArgs(sqlSelectAiModelById(id)));
    if (!row) throw notFound('模型配置不存在');
    return toItem(row);
  }

  async resolve(id?: number | null): Promise<{
    row: AiModelRow;
    apiKey: string;
    item: AiModelItem;
  }> {
    await this.ensureDefault();
    const row = id
      ? await db.first<AiModelRow>(...toArgs(sqlSelectAiModelById(id)))
      : await db.first<AiModelRow>(...toArgs(sqlSelectDefaultAiModel()));
    if (!row) throw badRequest('尚未配置 AI 模型，请先在 AI 设置中添加模型');
    if (!row.enabled) throw badRequest('该 AI 模型已停用');
    const apiKey = decryptSecret(row.api_key_encrypted);
    if (!apiKey) throw badRequest('模型 API Key 未配置或无法解密');
    return { row, apiKey, item: toItem(row) };
  }

  async create(input: AiModelInput, operatorId: number): Promise<AiModelItem> {
    const provider = input.provider;
    if (!PROVIDERS[provider]) throw badRequest('未知的模型供应商');
    const baseUrl = (input.baseUrl || PROVIDERS[provider].baseUrl).trim();
    const model = (input.model || PROVIDERS[provider].model).trim();
    if (!baseUrl) throw badRequest('请填写 Base URL');
    if (!model) throw badRequest('请填写模型名称');
    const apiKey = input.apiKey?.trim() || (provider === 'deepseek' ? env.ai.deepseekApiKey : '');
    if (!apiKey) throw badRequest('请填写 API Key');
    const at = nowDateTime();
    const isDefault = input.isDefault ? 1 : 0;
    if (isDefault) {
      const clear = sqlClearAiModelDefault();
      await db.execute(clear.sql, clear.params);
    }
    const fragment = sqlInsertAiModel({
      name: input.name.trim(),
      provider,
      baseUrl,
      model,
      apiKeyEncrypted: encryptSecret(apiKey),
      temperature: Math.min(2, Math.max(0, Number(input.temperature ?? 0.3))),
      maxTokens: Math.min(8192, Math.max(64, Number(input.maxTokens ?? 1024))),
      enabled: input.enabled === false ? 0 : 1,
      isDefault,
      createdBy: operatorId,
      at,
    });
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.get(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw conflict('模型名称已存在');
      throw error;
    }
  }

  async update(id: number, input: Partial<AiModelInput>): Promise<AiModelItem> {
    const existing = await db.first<AiModelRow>(...toArgs(sqlSelectAiModelById(id)));
    if (!existing) throw notFound('模型配置不存在');
    const apiKey = input.apiKey?.trim();
    if (input.isDefault) {
      const clear = sqlClearAiModelDefault(id);
      await db.execute(clear.sql, clear.params);
    }
    const fragment = sqlUpdateAiModel(
      id,
      {
        name: input.name?.trim(),
        provider: input.provider,
        baseUrl: input.baseUrl?.trim(),
        model: input.model?.trim(),
        apiKeyEncrypted: apiKey ? encryptSecret(apiKey) : undefined,
        temperature:
          input.temperature !== undefined
            ? Math.min(2, Math.max(0, Number(input.temperature)))
            : undefined,
        maxTokens:
          input.maxTokens !== undefined
            ? Math.min(8192, Math.max(64, Number(input.maxTokens)))
            : undefined,
        enabled: input.enabled === undefined ? undefined : input.enabled ? 1 : 0,
        isDefault: input.isDefault === undefined ? undefined : input.isDefault ? 1 : 0,
      },
      nowDateTime(),
    );
    try {
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) throw conflict('模型名称已存在');
      throw error;
    }
    return this.get(id);
  }

  async remove(id: number): Promise<void> {
    await this.get(id);
    const agents = await db.first<{ total: number }>(
      'SELECT COUNT(*) AS total FROM iot_ai_agent WHERE model_id = ?',
      [id],
    );
    if (Number(agents?.total ?? 0) > 0) throw conflict('仍有 Agent 使用该模型，无法删除');
    const fragment = sqlDeleteAiModel(id);
    await db.execute(fragment.sql, fragment.params);
  }

  providerPreset(provider: AiProvider): { baseUrl: string; model: string } {
    return PROVIDERS[provider] ?? PROVIDERS.custom;
  }
}

export const aiModelService = new AiModelService();
