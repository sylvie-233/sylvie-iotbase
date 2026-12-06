import type {
  ApplyDeviceTemplateInput,
  AssetItem,
  CreateDeviceTemplateInput,
  CreateThingPartInput,
  DeviceTemplateDetail,
  DeviceTemplateSummary,
  Paginated,
  ProductDetail,
  ThingModel,
  ThingPart,
  ThingPartBulkResult,
  ThingPartDefinition,
  ThingPartKind,
  UpdateDeviceTemplateInput,
} from '@iotbase/types';
import { buildPaginated, normalizePage, nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlCountParts,
  sqlCountTemplates,
  sqlDeleteAsset,
  sqlDeletePart,
  sqlDeleteTemplate,
  sqlInsertAsset,
  sqlInsertPart,
  sqlInsertTemplate,
  sqlSelectAssets,
  sqlSelectParts,
  sqlSelectTemplateById,
  sqlSelectTemplates,
  sqlUpdateTemplate,
  type AssetRow,
  type DeviceTemplateRow,
  type ThingPartRow,
} from '../sql/resource.sql.js';
import { badRequest, conflict, notFound } from '../utils/errors.js';
import { productService } from './product.service.js';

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

function stripModelIds(model: ThingModel): ThingModel {
  return {
    properties: model.properties.map(({ id: _id, ...rest }) => rest),
    services: model.services.map(({ id: _id, ...rest }) => rest),
    events: model.events.map(({ id: _id, ...rest }) => rest),
  };
}

function stripDefinitionId(definition: ThingPartDefinition): ThingPartDefinition {
  const { id: _id, ...rest } = definition;
  return rest as ThingPartDefinition;
}

function toTemplateSummary(row: DeviceTemplateRow): DeviceTemplateSummary {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    icon: row.icon,
    description: row.description,
    defaultTags: parseJson<string[]>(row.default_tags, []),
    counts: {
      property: Number(row.property_count ?? 0),
      service: Number(row.service_count ?? 0),
      event: Number(row.event_count ?? 0),
    },
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toTemplateDetail(row: DeviceTemplateRow): DeviceTemplateDetail {
  return {
    ...toTemplateSummary(row),
    thingModel: parseJson<ThingModel>(row.thing_model, {
      properties: [],
      services: [],
      events: [],
    }),
  };
}

function toPart(row: ThingPartRow): ThingPart {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    kind: row.kind,
    identifier: row.identifier,
    definition: parseJson<ThingPartDefinition>(row.definition, {
      identifier: row.identifier,
      name: row.name,
    } as ThingPartDefinition),
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toAsset(row: AssetRow): AssetItem {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes ?? 0),
    dataUrl: row.data_url,
    description: row.description,
    createdAt: row.created_at,
  };
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

class ResourceService {
  async listTemplates(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
  }): Promise<Paginated<DeviceTemplateSummary>> {
    const { page, pageSize, offset } = normalizePage(query);
    const listFragment = sqlSelectTemplates(query.keyword, pageSize, offset);
    const countFragment = sqlCountTemplates(query.keyword);
    const [rows, countRow] = await Promise.all([
      db.rows<DeviceTemplateRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toTemplateSummary), countRow?.total ?? 0, page, pageSize);
  }

  async getTemplate(templateId: number): Promise<DeviceTemplateDetail> {
    const row = await db.first<DeviceTemplateRow>(...toArgs(sqlSelectTemplateById(templateId)));
    if (!row) throw notFound('设备模板不存在');
    return toTemplateDetail(row);
  }

  /** 从现有产品快照物模型与描述，保存为可复用模板 */
  async createTemplateFromProduct(
    input: CreateDeviceTemplateInput,
    operatorId: number,
  ): Promise<DeviceTemplateDetail> {
    const product = await productService.get(input.productId);
    const model = stripModelIds(await productService.getThingModel(input.productId));
    const at = nowDateTime();
    const fragment = sqlInsertTemplate(
      {
        name: input.name,
        category: input.category ?? product.category,
        icon: input.icon ?? null,
        description: input.description ?? product.description,
        thingModel: model,
        defaultTags: input.defaultTags ?? [],
        createdBy: operatorId,
      },
      at,
    );
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.getTemplate(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('设备模板名称已存在');
      }
      throw error;
    }
  }

  async updateTemplate(
    templateId: number,
    input: UpdateDeviceTemplateInput,
  ): Promise<DeviceTemplateDetail> {
    await this.getTemplate(templateId);
    let thingModel: ThingModel | undefined;
    if (input.syncFromProductId !== undefined) {
      // getThingModel 内部会校验产品存在
      thingModel = stripModelIds(await productService.getThingModel(input.syncFromProductId));
    }
    const fragment = sqlUpdateTemplate(
      templateId,
      {
        name: input.name,
        category: input.category,
        icon: input.icon,
        description: input.description,
        thingModel,
        defaultTags: input.defaultTags,
      },
      nowDateTime(),
    );
    try {
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('设备模板名称已存在');
      }
      throw error;
    }
    return this.getTemplate(templateId);
  }

  async removeTemplate(templateId: number): Promise<void> {
    await this.getTemplate(templateId);
    const fragment = sqlDeleteTemplate(templateId);
    await db.execute(fragment.sql, fragment.params);
  }

  /** 应用模板：创建产品并写入模板物模型，失败时回滚已创建的产品 */
  async applyTemplate(
    templateId: number,
    input: ApplyDeviceTemplateInput,
    operatorId: number,
  ): Promise<ProductDetail> {
    const template = await this.getTemplate(templateId);
    const product = await productService.create(
      {
        name: input.name,
        category: input.category ?? template.category,
        description: input.description ?? template.description,
        status: 'dev',
      },
      operatorId,
    );
    try {
      await productService.saveThingModel(product.id, template.thingModel);
    } catch (error) {
      await productService.remove(product.id).catch(() => undefined);
      throw error;
    }
    return productService.get(product.id);
  }

  async listParts(query: {
    page?: number;
    pageSize?: number;
    keyword?: string;
    kind?: string;
  }): Promise<Paginated<ThingPart>> {
    const { page, pageSize, offset } = normalizePage(query);
    const filters = { keyword: query.keyword, kind: query.kind };
    const listFragment = sqlSelectParts(filters, pageSize, offset);
    const countFragment = sqlCountParts(filters);
    const [rows, countRow] = await Promise.all([
      db.rows<ThingPartRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toPart), countRow?.total ?? 0, page, pageSize);
  }

  async getPart(partId: number): Promise<ThingPart> {
    const rows = await db.rows<ThingPartRow>('SELECT * FROM iot_thing_part WHERE id = ? LIMIT 1', [
      partId,
    ]);
    const row = rows[0];
    if (!row) throw notFound('部件不存在');
    return toPart(row);
  }

  async createPart(input: CreateThingPartInput, operatorId: number): Promise<ThingPart> {
    const definition = stripDefinitionId(input.definition);
    if (!definition.identifier) throw badRequest('部件定义缺少标识符');
    const fragment = sqlInsertPart(
      {
        name: input.name,
        category: input.category ?? null,
        kind: input.kind,
        identifier: definition.identifier,
        definition,
        description: input.description ?? null,
        createdBy: operatorId,
      },
      nowDateTime(),
    );
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.getPart(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict(`部件 ${input.kind}:${definition.identifier} 已存在`);
      }
      throw error;
    }
  }

  /** 批量导入部件：逐条创建，冲突或非法项记入 skipped，不阻断其他部件 */
  async bulkCreateParts(
    items: CreateThingPartInput[],
    operatorId: number,
  ): Promise<ThingPartBulkResult> {
    const created: ThingPart[] = [];
    const skipped: ThingPartBulkResult['skipped'] = [];
    const seen = new Set<string>();
    for (const item of items) {
      const identifier = item.definition?.identifier ?? '';
      const key = `${item.kind}:${identifier}`;
      if (!identifier) {
        skipped.push({ identifier, kind: item.kind as ThingPartKind, reason: '缺少标识符' });
        continue;
      }
      if (seen.has(key)) {
        skipped.push({ identifier, kind: item.kind, reason: '本次导入内标识符重复' });
        continue;
      }
      seen.add(key);
      try {
        created.push(await this.createPart(item, operatorId));
      } catch (error) {
        skipped.push({
          identifier,
          kind: item.kind,
          reason: error instanceof Error ? error.message : '创建失败',
        });
      }
    }
    return { created, skipped };
  }

  async removePart(partId: number): Promise<void> {
    await this.getPart(partId);
    const fragment = sqlDeletePart(partId);
    await db.execute(fragment.sql, fragment.params);
  }

  async listAssets(kind?: string): Promise<AssetItem[]> {
    const fragment = sqlSelectAssets(kind, 200);
    const rows = await db.rows<AssetRow>(fragment.sql, fragment.params);
    return rows.map(toAsset);
  }

  async createAsset(
    input: {
      name: string;
      kind: string;
      mimeType: string;
      dataUrl: string;
      description?: string | null;
    },
    operatorId: number,
  ): Promise<AssetItem> {
    const comma = input.dataUrl.indexOf(',');
    if (!input.dataUrl.startsWith(`data:${input.mimeType};base64,`) || comma < 0) {
      throw badRequest('素材 data URL 与 MIME 类型不匹配');
    }
    const base64 = input.dataUrl.slice(comma + 1);
    const sizeBytes = Math.ceil((base64.length * 3) / 4);
    if (sizeBytes > 512 * 1024) throw badRequest('单个素材不能超过 512KB');
    const at = nowDateTime();
    const fragment = sqlInsertAsset(
      {
        name: input.name,
        kind: input.kind,
        mimeType: input.mimeType,
        sizeBytes,
        dataUrl: input.dataUrl,
        description: input.description ?? null,
        createdBy: operatorId,
      },
      at,
    );
    const result = await db.execute(fragment.sql, fragment.params);
    const rows = await db.rows<AssetRow>('SELECT * FROM iot_asset WHERE id = ? LIMIT 1', [
      result.insertId,
    ]);
    const row = rows[0];
    if (!row) throw notFound('素材不存在');
    return toAsset(row);
  }

  async removeAsset(assetId: number): Promise<void> {
    const rows = await db.rows<AssetRow>('SELECT * FROM iot_asset WHERE id = ? LIMIT 1', [assetId]);
    if (!rows[0]) throw notFound('素材不存在');
    const fragment = sqlDeleteAsset(assetId);
    await db.execute(fragment.sql, fragment.params);
  }
}

export const resourceService = new ResourceService();
