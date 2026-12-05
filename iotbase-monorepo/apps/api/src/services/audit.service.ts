import { nowDateTime } from '@iotbase/utils';
import type { AuditLogItem, Paginated } from '@iotbase/types';
import { normalizePage, buildPaginated } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlCountAuditLogs,
  sqlInsertAuditLog,
  sqlSelectAuditLogs,
  type AuditEntry,
  type AuditLogRow,
} from '../sql/auth.sql.js';
import { moduleLogger } from '../utils/logger.js';

const log = moduleLogger('audit');

export interface AuditListQuery {
  page?: number;
  pageSize?: number;
  username?: string;
  action?: string;
  resource?: string;
  startTime?: string;
  endTime?: string;
}

class AuditService {
  /** 写入审计日志，失败仅记录日志、不影响业务 */
  async record(entry: AuditEntry): Promise<void> {
    try {
      const fragment = sqlInsertAuditLog(entry, nowDateTime());
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      log.warn({ err: error }, '审计日志写入失败');
    }
  }

  async list(query: AuditListQuery): Promise<Paginated<AuditLogItem>> {
    const { page, pageSize, offset } = normalizePage(query);
    const filters = {
      username: query.username,
      action: query.action,
      resource: query.resource,
      startTime: query.startTime,
      endTime: query.endTime,
    };
    const listFragment = sqlSelectAuditLogs(filters, pageSize, offset);
    const countFragment = sqlCountAuditLogs(filters);
    const [rows, countRow] = await Promise.all([
      db.rows<AuditLogRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    const list: AuditLogItem[] = rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      username: row.username,
      action: row.action,
      resource: row.resource,
      resourceId: row.resource_id,
      method: row.method,
      path: row.path,
      status: row.status,
      ip: row.ip,
      userAgent: row.user_agent,
      detail: row.detail ? safeParse(row.detail) : null,
      createdAt: row.created_at,
    }));
    return buildPaginated(list, countRow?.total ?? 0, page, pageSize);
  }
}

function safeParse(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

export const auditService = new AuditService();
