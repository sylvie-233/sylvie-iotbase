import type { SqlFragment } from '@iotbase/db';

export interface DeviceTemplateRow {
  id: number;
  name: string;
  category: string | null;
  icon: string | null;
  description: string | null;
  thing_model: unknown;
  default_tags: unknown;
  property_count?: number;
  service_count?: number;
  event_count?: number;
  created_at: string;
  updated_at: string;
}

const TEMPLATE_SUMMARY_COLUMNS = `id, name, category, icon, description, default_tags,
  JSON_LENGTH(thing_model, '$.properties') AS property_count,
  JSON_LENGTH(thing_model, '$.services') AS service_count,
  JSON_LENGTH(thing_model, '$.events') AS event_count,
  created_at, updated_at`;

function templateFilter(keyword: string | undefined): { where: string; params: unknown[] } {
  if (!keyword) return { where: '', params: [] };
  const like = `%${keyword}%`;
  return {
    where: 'WHERE (name LIKE ? OR category LIKE ? OR description LIKE ?)',
    params: [like, like, like],
  };
}

export function sqlSelectTemplates(
  keyword: string | undefined,
  limit: number,
  offset: number,
): SqlFragment {
  const filter = templateFilter(keyword);
  return {
    sql: `SELECT ${TEMPLATE_SUMMARY_COLUMNS} FROM iot_device_template ${filter.where}
          ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
    params: [...filter.params, limit, offset],
  };
}

export function sqlCountTemplates(keyword: string | undefined): SqlFragment {
  const filter = templateFilter(keyword);
  return {
    sql: `SELECT COUNT(*) AS total FROM iot_device_template ${filter.where}`,
    params: filter.params,
  };
}

export function sqlSelectTemplateById(id: number): SqlFragment {
  return { sql: 'SELECT * FROM iot_device_template WHERE id = ? LIMIT 1', params: [id] };
}

export function sqlInsertTemplate(
  input: {
    name: string;
    category: string | null;
    icon: string | null;
    description: string | null;
    thingModel: unknown;
    defaultTags: string[];
    createdBy: number | null;
  },
  at: string,
): SqlFragment {
  return {
    sql: `INSERT INTO iot_device_template
            (name, category, icon, description, thing_model, default_tags, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.name,
      input.category,
      input.icon,
      input.description,
      JSON.stringify(input.thingModel),
      JSON.stringify(input.defaultTags),
      input.createdBy,
      at,
      at,
    ],
  };
}

export function sqlUpdateTemplate(
  id: number,
  input: {
    name?: string;
    category?: string | null;
    icon?: string | null;
    description?: string | null;
    thingModel?: unknown;
    defaultTags?: string[];
  },
  at: string,
): SqlFragment {
  const sets = ['updated_at = ?'];
  const params: unknown[] = [at];
  if (input.name !== undefined) {
    sets.push('name = ?');
    params.push(input.name);
  }
  if (input.category !== undefined) {
    sets.push('category = ?');
    params.push(input.category);
  }
  if (input.icon !== undefined) {
    sets.push('icon = ?');
    params.push(input.icon);
  }
  if (input.description !== undefined) {
    sets.push('description = ?');
    params.push(input.description);
  }
  if (input.thingModel !== undefined) {
    sets.push('thing_model = ?');
    params.push(JSON.stringify(input.thingModel));
  }
  if (input.defaultTags !== undefined) {
    sets.push('default_tags = ?');
    params.push(JSON.stringify(input.defaultTags));
  }
  params.push(id);
  return {
    sql: `UPDATE iot_device_template SET ${sets.join(', ')} WHERE id = ?`,
    params,
  };
}

export function sqlDeleteTemplate(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_device_template WHERE id = ?', params: [id] };
}

export interface ThingPartRow {
  id: number;
  name: string;
  category: string | null;
  kind: 'property' | 'service' | 'event';
  identifier: string;
  definition: unknown;
  description: string | null;
  created_at: string;
  updated_at: string;
}

function partFilter(filters: { kind?: string; keyword?: string }): {
  where: string;
  params: unknown[];
} {
  const conditions: string[] = [];
  const params: unknown[] = [];
  if (filters.kind) {
    conditions.push('kind = ?');
    params.push(filters.kind);
  }
  if (filters.keyword) {
    const like = `%${filters.keyword}%`;
    conditions.push('(name LIKE ? OR identifier LIKE ? OR category LIKE ? OR description LIKE ?)');
    params.push(like, like, like, like);
  }
  return {
    where: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export function sqlSelectParts(
  filters: { kind?: string; keyword?: string },
  limit: number,
  offset: number,
): SqlFragment {
  const filter = partFilter(filters);
  return {
    sql: `SELECT * FROM iot_thing_part ${filter.where}
          ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
    params: [...filter.params, limit, offset],
  };
}

export function sqlCountParts(filters: { kind?: string; keyword?: string }): SqlFragment {
  const filter = partFilter(filters);
  return {
    sql: `SELECT COUNT(*) AS total FROM iot_thing_part ${filter.where}`,
    params: filter.params,
  };
}

export function sqlInsertPart(
  input: {
    name: string;
    category: string | null;
    kind: 'property' | 'service' | 'event';
    identifier: string;
    definition: unknown;
    description: string | null;
    createdBy: number | null;
  },
  at: string,
): SqlFragment {
  return {
    sql: `INSERT INTO iot_thing_part
            (name, category, kind, identifier, definition, description, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.name,
      input.category,
      input.kind,
      input.identifier,
      JSON.stringify(input.definition),
      input.description,
      input.createdBy,
      at,
      at,
    ],
  };
}

export function sqlDeletePart(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_thing_part WHERE id = ?', params: [id] };
}

export interface AssetRow {
  id: number;
  name: string;
  kind: string;
  mime_type: string;
  size_bytes: number;
  data_url: string;
  description: string | null;
  created_at: string;
}

export function sqlSelectAssets(kind: string | undefined, limit: number): SqlFragment {
  return {
    sql: kind
      ? 'SELECT * FROM iot_asset WHERE kind = ? ORDER BY created_at DESC LIMIT ?'
      : 'SELECT * FROM iot_asset ORDER BY created_at DESC LIMIT ?',
    params: kind ? [kind, limit] : [limit],
  };
}

export function sqlInsertAsset(
  input: {
    name: string;
    kind: string;
    mimeType: string;
    sizeBytes: number;
    dataUrl: string;
    description: string | null;
    createdBy: number | null;
  },
  at: string,
): SqlFragment {
  return {
    sql: `INSERT INTO iot_asset
            (name, kind, mime_type, size_bytes, data_url, description, created_by, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    params: [
      input.name,
      input.kind,
      input.mimeType,
      input.sizeBytes,
      input.dataUrl,
      input.description,
      input.createdBy,
      at,
    ],
  };
}

export function sqlDeleteAsset(id: number): SqlFragment {
  return { sql: 'DELETE FROM iot_asset WHERE id = ?', params: [id] };
}
