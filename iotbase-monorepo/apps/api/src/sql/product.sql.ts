import type { SqlFragment } from '@iotbase/db';
import { escapeLike } from '@iotbase/utils';

export interface ProductRow {
  id: number;
  product_key: string;
  name: string;
  category: string | null;
  description: string | null;
  status: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
  device_count?: number;
  property_count?: number;
  service_count?: number;
  event_count?: number;
}

export interface ThingModelRow {
  id: number;
  product_id: number;
  kind: 'property' | 'service' | 'event';
  identifier: string;
  name: string;
  data_type: string | null;
  access_mode: string | null;
  event_level: string | null;
  call_type: string | null;
  specs: unknown;
  input_schema: unknown;
  output_schema: unknown;
  description: string | null;
  sort_order: number;
}

const COUNT_COLUMNS = `
  (SELECT COUNT(*) FROM iot_thing_model t WHERE t.product_id = p.id AND t.kind = 'property') AS property_count,
  (SELECT COUNT(*) FROM iot_thing_model t WHERE t.product_id = p.id AND t.kind = 'service') AS service_count,
  (SELECT COUNT(*) FROM iot_thing_model t WHERE t.product_id = p.id AND t.kind = 'event') AS event_count,
  (SELECT COUNT(*) FROM iot_device d WHERE d.product_id = p.id) AS device_count
`;

function productFilters(keyword?: string, status?: string): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (keyword) {
    clauses.push("(p.name LIKE ? ESCAPE '\\\\' OR p.product_key LIKE ? ESCAPE '\\\\')");
    const like = `%${escapeLike(keyword)}%`;
    params.push(like, like);
  }
  if (status) {
    clauses.push('p.status = ?');
    params.push(status);
  }
  return { where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export const sqlSelectProducts = (
  keyword: string | undefined,
  status: string | undefined,
  limit: number,
  offset: number,
): SqlFragment => {
  const { where, params } = productFilters(keyword, status);
  return {
    sql: `SELECT p.*, ${COUNT_COLUMNS} FROM iot_product p ${where} ORDER BY p.id DESC LIMIT ? OFFSET ?`,
    params: [...params, limit, offset],
  };
};

export const sqlCountProducts = (
  keyword: string | undefined,
  status: string | undefined,
): SqlFragment => {
  const { where, params } = productFilters(keyword, status);
  return { sql: `SELECT COUNT(*) AS total FROM iot_product p ${where}`, params };
};

export const sqlSelectProductById = (id: number): SqlFragment => ({
  sql: `SELECT p.*, ${COUNT_COLUMNS} FROM iot_product p WHERE p.id = ? LIMIT 1`,
  params: [id],
});

export const sqlSelectProductByKey = (productKey: string): SqlFragment => ({
  sql: 'SELECT id FROM iot_product WHERE product_key = ? LIMIT 1',
  params: [productKey],
});

/** 批量导入设备时按 ProductKey 解析产品 id / 名称 / 状态 */
export const sqlSelectProductBriefByKey = (productKey: string): SqlFragment => ({
  sql: 'SELECT id, name, status FROM iot_product WHERE product_key = ? LIMIT 1',
  params: [productKey],
});

export const sqlInsertProduct = (
  productKey: string,
  name: string,
  category: string | null,
  description: string | null,
  status: string,
  createdBy: number | null,
  at: string,
): SqlFragment => ({
  sql: `INSERT INTO iot_product (product_key, name, category, description, status, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [productKey, name, category, description, status, createdBy, at, at],
});

export const sqlUpdateProduct = (
  id: number,
  fields: {
    name?: string;
    category?: string | null;
    description?: string | null;
    status?: string;
  },
  at: string,
): SqlFragment => {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (fields.name !== undefined) {
    sets.push('name = ?');
    params.push(fields.name);
  }
  if (fields.category !== undefined) {
    sets.push('category = ?');
    params.push(fields.category);
  }
  if (fields.description !== undefined) {
    sets.push('description = ?');
    params.push(fields.description);
  }
  if (fields.status !== undefined) {
    sets.push('status = ?');
    params.push(fields.status);
  }
  sets.push('updated_at = ?');
  params.push(at, id);
  return { sql: `UPDATE iot_product SET ${sets.join(', ')} WHERE id = ?`, params };
};

export const sqlDeleteProduct = (id: number): SqlFragment => ({
  sql: 'DELETE FROM iot_product WHERE id = ?',
  params: [id],
});

export const sqlSelectThingModel = (productId: number): SqlFragment => ({
  sql: 'SELECT * FROM iot_thing_model WHERE product_id = ? ORDER BY kind ASC, sort_order ASC, id ASC',
  params: [productId],
});

export const sqlDeleteThingModel = (productId: number): SqlFragment => ({
  sql: 'DELETE FROM iot_thing_model WHERE product_id = ?',
  params: [productId],
});

export interface ThingModelInsert {
  kind: 'property' | 'service' | 'event';
  identifier: string;
  name: string;
  dataType: string | null;
  accessMode: string | null;
  eventLevel: string | null;
  callType: string | null;
  specs: unknown;
  inputSchema: unknown;
  outputSchema: unknown;
  description: string | null;
  sortOrder: number;
}

export const sqlInsertThingModel = (productId: number, item: ThingModelInsert, at: string): SqlFragment => ({
  sql: `INSERT INTO iot_thing_model
        (product_id, kind, identifier, name, data_type, access_mode, event_level, call_type,
         specs, input_schema, output_schema, description, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    productId,
    item.kind,
    item.identifier,
    item.name,
    item.dataType,
    item.accessMode,
    item.eventLevel,
    item.callType,
    item.specs === null || item.specs === undefined ? null : JSON.stringify(item.specs),
    item.inputSchema === null || item.inputSchema === undefined
      ? null
      : JSON.stringify(item.inputSchema),
    item.outputSchema === null || item.outputSchema === undefined
      ? null
      : JSON.stringify(item.outputSchema),
    item.description,
    item.sortOrder,
    at,
    at,
  ],
});
