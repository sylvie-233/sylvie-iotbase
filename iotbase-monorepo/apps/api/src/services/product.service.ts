import type {
  ProductDetail,
  ProductItem,
  ThingEvent,
  ThingModel,
  ThingParam,
  ThingProperty,
  ThingService,
  Paginated,
} from '@iotbase/types';
import { buildPaginated, generateProductKey, normalizePage, nowDateTime } from '@iotbase/utils';
import { cache, db } from '../clients.js';
import {
  sqlCountProducts,
  sqlDeleteProduct,
  sqlDeleteThingModel,
  sqlInsertProduct,
  sqlInsertThingModel,
  sqlSelectProductBriefByKey,
  sqlSelectProductById,
  sqlSelectProductByKey,
  sqlSelectProducts,
  sqlSelectThingModel,
  sqlUpdateProduct,
  type ProductRow,
  type ThingModelRow,
} from '../sql/product.sql.js';
import { conflict, notFound } from '../utils/errors.js';

export interface ProductListQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  status?: string;
}

export interface ProductInput {
  name: string;
  productKey?: string;
  category?: string | null;
  description?: string | null;
  status?: string;
}

export interface ProductUpdateInput {
  name?: string;
  category?: string | null;
  description?: string | null;
  status?: string;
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

function toProduct(row: ProductRow): ProductDetail {
  return {
    id: row.id,
    productKey: row.product_key,
    name: row.name,
    category: row.category,
    description: row.description,
    status: row.status as ProductItem['status'],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deviceCount: row.device_count ?? 0,
    thingCounts: {
      property: row.property_count ?? 0,
      service: row.service_count ?? 0,
      event: row.event_count ?? 0,
    },
  };
}

function toThingModel(rows: ThingModelRow[]): ThingModel {
  const model: ThingModel = { properties: [], services: [], events: [] };
  for (const row of rows) {
    if (row.kind === 'property') {
      const property: ThingProperty = {
        id: row.id,
        identifier: row.identifier,
        name: row.name,
        dataType: (row.data_type ?? 'text') as ThingProperty['dataType'],
        accessMode: (row.access_mode ?? 'r') as ThingProperty['accessMode'],
        specs: parseJson(row.specs, null),
        description: row.description,
      };
      model.properties.push(property);
    } else if (row.kind === 'service') {
      const service: ThingService = {
        id: row.id,
        identifier: row.identifier,
        name: row.name,
        callType: (row.call_type ?? 'sync') as ThingService['callType'],
        inputParams: parseJson<ThingParam[]>(row.input_schema, []),
        outputParams: parseJson<ThingParam[]>(row.output_schema, []),
        description: row.description,
      };
      model.services.push(service);
    } else if (row.kind === 'event') {
      const event: ThingEvent = {
        id: row.id,
        identifier: row.identifier,
        name: row.name,
        eventLevel: (row.event_level ?? 'info') as ThingEvent['eventLevel'],
        outputParams: parseJson<ThingParam[]>(row.output_schema, []),
        description: row.description,
      };
      model.events.push(event);
    }
  }
  return model;
}

class ProductService {
  async list(query: ProductListQuery): Promise<Paginated<ProductDetail>> {
    const { page, pageSize, offset } = normalizePage(query);
    const listFragment = sqlSelectProducts(query.keyword, query.status, pageSize, offset);
    const countFragment = sqlCountProducts(query.keyword, query.status);
    const [rows, countRow] = await Promise.all([
      db.rows<ProductRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    return buildPaginated(rows.map(toProduct), countRow?.total ?? 0, page, pageSize);
  }

  async get(productId: number): Promise<ProductDetail> {
    const fragment = sqlSelectProductById(productId);
    const row = await db.first<ProductRow>(fragment.sql, fragment.params);
    if (!row) throw notFound('产品不存在');
    return toProduct(row);
  }

  /** 设备批量导入用：按 ProductKey 查最小信息，不存在时返回 null */
  async getBriefByKey(
    productKey: string,
  ): Promise<{ id: number; name: string; status: string } | null> {
    const fragment = sqlSelectProductBriefByKey(productKey);
    const row = await db.first<{ id: number; name: string; status: string }>(
      fragment.sql,
      fragment.params,
    );
    return row ?? null;
  }

  async create(input: ProductInput, operatorId: number): Promise<ProductDetail> {
    const productKey = input.productKey?.trim().toUpperCase() || generateProductKey();
    if (!/^[A-Z0-9]{8,32}$/.test(productKey)) {
      throw conflict('ProductKey 只能由 8-32 位大写字母或数字组成');
    }
    const existing = await db.first<{ id: number }>(
      ...toArgs(sqlSelectProductByKey(productKey)),
    );
    if (existing) throw conflict('ProductKey 已存在');

    const at = nowDateTime();
    const fragment = sqlInsertProduct(
      productKey,
      input.name,
      input.category ?? null,
      input.description ?? null,
      input.status ?? 'dev',
      operatorId,
      at,
    );
    try {
      const result = await db.execute(fragment.sql, fragment.params);
      return this.get(result.insertId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('ProductKey 已存在');
      }
      throw error;
    }
  }

  async update(productId: number, input: ProductUpdateInput): Promise<ProductDetail> {
    const fragment = sqlSelectProductById(productId);
    const existing = await db.first<ProductRow>(fragment.sql, fragment.params);
    if (!existing) throw notFound('产品不存在');
    const updateFragment = sqlUpdateProduct(productId, input, nowDateTime());
    await db.execute(updateFragment.sql, updateFragment.params);
    return this.get(productId);
  }

  async remove(productId: number): Promise<void> {
    const row = await db.first<ProductRow>(
      ...toArgs(sqlSelectProductById(productId)),
    );
    if (!row) throw notFound('产品不存在');
    if ((row.device_count ?? 0) > 0) {
      throw conflict('产品下仍有设备，无法删除');
    }
    await db.transaction(async (conn) => {
      const modelFragment = sqlDeleteThingModel(productId);
      await conn.query(modelFragment.sql, modelFragment.params);
      const productFragment = sqlDeleteProduct(productId);
      await conn.query(productFragment.sql, productFragment.params);
    });
  }

  async getThingModel(productId: number): Promise<ThingModel> {
    await this.get(productId);
    const fragment = sqlSelectThingModel(productId);
    const rows = await db.rows<ThingModelRow>(fragment.sql, fragment.params);
    return toThingModel(rows);
  }

  async saveThingModel(productId: number, model: ThingModel): Promise<ThingModel> {
    await this.get(productId);

    const identifiers = [
      ...model.properties.map((item) => item.identifier),
      ...model.services.map((item) => item.identifier),
      ...model.events.map((item) => item.identifier),
    ];
    const seen = new Set<string>();
    for (const identifier of identifiers) {
      if (seen.has(identifier)) {
        throw conflict(`物模型标识符重复：${identifier}`);
      }
      seen.add(identifier);
    }

    const at = nowDateTime();
    await db.transaction(async (conn) => {
      const deleteFragment = sqlDeleteThingModel(productId);
      await conn.query(deleteFragment.sql, deleteFragment.params);

      for (const [index, item] of model.properties.entries()) {
        const fragment = sqlInsertThingModel(
          productId,
          {
            kind: 'property',
            identifier: item.identifier,
            name: item.name,
            dataType: item.dataType,
            accessMode: item.accessMode,
            eventLevel: null,
            callType: null,
            specs: item.specs ?? null,
            inputSchema: null,
            outputSchema: null,
            description: item.description ?? null,
            sortOrder: index,
          },
          at,
        );
        await conn.query(fragment.sql, fragment.params);
      }

      for (const [index, item] of model.services.entries()) {
        const fragment = sqlInsertThingModel(
          productId,
          {
            kind: 'service',
            identifier: item.identifier,
            name: item.name,
            dataType: null,
            accessMode: null,
            eventLevel: null,
            callType: item.callType,
            specs: null,
            inputSchema: item.inputParams ?? [],
            outputSchema: item.outputParams ?? [],
            description: item.description ?? null,
            sortOrder: index,
          },
          at,
        );
        await conn.query(fragment.sql, fragment.params);
      }

      for (const [index, item] of model.events.entries()) {
        const fragment = sqlInsertThingModel(
          productId,
          {
            kind: 'event',
            identifier: item.identifier,
            name: item.name,
            dataType: null,
            accessMode: null,
            eventLevel: item.eventLevel,
            callType: null,
            specs: null,
            inputSchema: null,
            outputSchema: item.outputParams ?? [],
            description: item.description ?? null,
            sortOrder: index,
          },
          at,
        );
        await conn.query(fragment.sql, fragment.params);
      }
    });

    await cache.del(`product:model:${productId}`);
    return this.getThingModel(productId);
  }
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

export const productService = new ProductService();
