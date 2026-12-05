import type { SqlFragment } from '@iotbase/db';
import { escapeLike } from '@iotbase/utils';

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: number;
  is_super_admin: number;
  last_login_at: string | null;
  last_login_ip: string | null;
  created_at: string;
  updated_at: string;
}

export interface RoleBriefRow {
  user_id: number;
  role_id: number;
  code: string;
  name: string;
}

export interface RoleRow {
  id: number;
  code: string;
  name: string;
  description: string | null;
  is_builtin: number;
  created_at: string;
  updated_at: string;
  user_count?: number;
}

export interface PermissionRow {
  id: number;
  code: string;
  name: string;
  group_name: string;
  description: string | null;
}

export interface AuditLogRow {
  id: number;
  user_id: number | null;
  username: string | null;
  action: string;
  resource: string;
  resource_id: string | null;
  method: string;
  path: string;
  status: number;
  ip: string | null;
  user_agent: string | null;
  detail: unknown;
  created_at: string;
}

export const sqlSelectUserByUsername = (username: string): SqlFragment => ({
  sql: 'SELECT * FROM sys_user WHERE username = ? LIMIT 1',
  params: [username],
});

export const sqlSelectUserById = (id: number): SqlFragment => ({
  sql: 'SELECT * FROM sys_user WHERE id = ? LIMIT 1',
  params: [id],
});

export const sqlSelectUserRolesAndPermissions = (userId: number): SqlFragment => ({
  sql: `SELECT r.code AS role_code, p.code AS permission_code
        FROM sys_user_role ur
        JOIN sys_role r ON r.id = ur.role_id
        LEFT JOIN sys_role_permission rp ON rp.role_id = r.id
        LEFT JOIN sys_permission p ON p.id = rp.permission_id
        WHERE ur.user_id = ?`,
  params: [userId],
});

export const sqlSelectAllPermissions = (): SqlFragment => ({
  sql: 'SELECT * FROM sys_permission ORDER BY group_name, id',
  params: [],
});

export const sqlUpdateLastLogin = (userId: number, ip: string, at: string): SqlFragment => ({
  sql: 'UPDATE sys_user SET last_login_at = ?, last_login_ip = ? WHERE id = ?',
  params: [at, ip, userId],
});

export const sqlUpdatePassword = (userId: number, hash: string, at: string): SqlFragment => ({
  sql: 'UPDATE sys_user SET password_hash = ?, updated_at = ? WHERE id = ?',
  params: [hash, at, userId],
});

function userFilters(keyword?: string, status?: number): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (keyword) {
    clauses.push("(username LIKE ? ESCAPE '\\\\' OR name LIKE ? ESCAPE '\\\\')");
    const like = `%${escapeLike(keyword)}%`;
    params.push(like, like);
  }
  if (status === 0 || status === 1) {
    clauses.push('status = ?');
    params.push(status);
  }
  return { where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export const sqlSelectUsers = (
  keyword: string | undefined,
  status: number | undefined,
  limit: number,
  offset: number,
): SqlFragment => {
  const { where, params } = userFilters(keyword, status);
  return {
    sql: `SELECT id, username, name, email, phone, status, is_super_admin, last_login_at, created_at
          FROM sys_user ${where} ORDER BY id ASC LIMIT ? OFFSET ?`,
    params: [...params, limit, offset],
  };
};

export const sqlCountUsers = (keyword: string | undefined, status: number | undefined): SqlFragment => {
  const { where, params } = userFilters(keyword, status);
  return { sql: `SELECT COUNT(*) AS total FROM sys_user ${where}`, params };
};

export const sqlSelectRolesByUserIds = (userIds: number[]): SqlFragment => {
  if (userIds.length === 0) return { sql: 'SELECT 1 WHERE 1 = 0', params: [] };
  const placeholders = userIds.map(() => '?').join(',');
  return {
    sql: `SELECT ur.user_id, r.id AS role_id, r.code, r.name
          FROM sys_user_role ur JOIN sys_role r ON r.id = ur.role_id
          WHERE ur.user_id IN (${placeholders})`,
    params: userIds,
  };
};

export const sqlInsertUser = (
  username: string,
  passwordHash: string,
  name: string,
  email: string | null,
  phone: string | null,
  at: string,
): SqlFragment => ({
  sql: `INSERT INTO sys_user (username, password_hash, name, email, phone, status, is_super_admin, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, 0, ?, ?)`,
  params: [username, passwordHash, name, email, phone, at, at],
});

export const sqlUpdateUser = (
  userId: number,
  fields: { name?: string; email?: string | null; phone?: string | null; status?: number },
  at: string,
): SqlFragment => {
  const sets: string[] = [];
  const params: unknown[] = [];
  if (fields.name !== undefined) {
    sets.push('name = ?');
    params.push(fields.name);
  }
  if (fields.email !== undefined) {
    sets.push('email = ?');
    params.push(fields.email);
  }
  if (fields.phone !== undefined) {
    sets.push('phone = ?');
    params.push(fields.phone);
  }
  if (fields.status !== undefined) {
    sets.push('status = ?');
    params.push(fields.status);
  }
  sets.push('updated_at = ?');
  params.push(at, userId);
  return { sql: `UPDATE sys_user SET ${sets.join(', ')} WHERE id = ?`, params };
};

export const sqlDeleteUserRoles = (userId: number): SqlFragment => ({
  sql: 'DELETE FROM sys_user_role WHERE user_id = ?',
  params: [userId],
});

export const sqlInsertUserRoles = (userId: number, roleIds: number[]): SqlFragment => {
  if (roleIds.length === 0) return { sql: 'SELECT 1', params: [] };
  const values = roleIds.map(() => '(?, ?)').join(',');
  return {
    sql: `INSERT IGNORE INTO sys_user_role (user_id, role_id) VALUES ${values}`,
    params: roleIds.flatMap((roleId) => [userId, roleId]),
  };
};

export const sqlSelectRoles = (): SqlFragment => ({
  sql: `SELECT r.*, (SELECT COUNT(*) FROM sys_user_role ur WHERE ur.role_id = r.id) AS user_count
        FROM sys_role r ORDER BY r.id ASC`,
  params: [],
});

export const sqlSelectRoleById = (id: number): SqlFragment => ({
  sql: `SELECT r.*, (SELECT COUNT(*) FROM sys_user_role ur WHERE ur.role_id = r.id) AS user_count
        FROM sys_role r WHERE r.id = ? LIMIT 1`,
  params: [id],
});

export const sqlSelectRolesByIds = (ids: number[]): SqlFragment => {
  if (ids.length === 0) return { sql: 'SELECT 1 WHERE 1 = 0', params: [] };
  const placeholders = ids.map(() => '?').join(',');
  return {
    sql: `SELECT id, code, name FROM sys_role WHERE id IN (${placeholders})`,
    params: [...ids],
  };
};

export const sqlSelectRolePermissions = (roleIds: number[]): SqlFragment => {
  if (roleIds.length === 0) return { sql: 'SELECT 1 WHERE 1 = 0', params: [] };
  const placeholders = roleIds.map(() => '?').join(',');
  return {
    sql: `SELECT rp.role_id, p.code
          FROM sys_role_permission rp JOIN sys_permission p ON p.id = rp.permission_id
          WHERE rp.role_id IN (${placeholders})`,
    params: roleIds,
  };
};

export const sqlInsertRole = (
  code: string,
  name: string,
  description: string | null,
  at: string,
): SqlFragment => ({
  sql: `INSERT INTO sys_role (code, name, description, is_builtin, created_at, updated_at)
        VALUES (?, ?, ?, 0, ?, ?)`,
  params: [code, name, description, at, at],
});

export const sqlUpdateRole = (
  roleId: number,
  name: string,
  description: string | null,
  at: string,
): SqlFragment => ({
  sql: 'UPDATE sys_role SET name = ?, description = ?, updated_at = ? WHERE id = ?',
  params: [name, description, at, roleId],
});

export const sqlDeleteRole = (roleId: number): SqlFragment => ({
  sql: 'DELETE FROM sys_role WHERE id = ? AND is_builtin = 0',
  params: [roleId],
});

export const sqlDeleteRolePermissions = (roleId: number): SqlFragment => ({
  sql: 'DELETE FROM sys_role_permission WHERE role_id = ?',
  params: [roleId],
});

export const sqlInsertRolePermissions = (roleId: number, permissionCodes: string[]): SqlFragment => {
  if (permissionCodes.length === 0) return { sql: 'SELECT 1', params: [] };
  const placeholders = permissionCodes.map(() => '?').join(',');
  return {
    sql: `INSERT IGNORE INTO sys_role_permission (role_id, permission_id)
          SELECT ?, id FROM sys_permission WHERE code IN (${placeholders})`,
    params: [roleId, ...permissionCodes],
  };
};

export const sqlCountRoleUsers = (roleId: number): SqlFragment => ({
  sql: 'SELECT COUNT(*) AS total FROM sys_user_role WHERE role_id = ?',
  params: [roleId],
});

export interface AuditEntry {
  userId: number | null;
  username: string | null;
  action: string;
  resource: string;
  resourceId: string | null;
  method: string;
  path: string;
  status: number;
  ip: string | null;
  userAgent: string | null;
  detail: unknown;
}

export const sqlInsertAuditLog = (entry: AuditEntry, at: string): SqlFragment => ({
  sql: `INSERT INTO sys_audit_log
        (user_id, username, action, resource, resource_id, method, path, status, ip, user_agent, detail, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  params: [
    entry.userId,
    entry.username,
    entry.action,
    entry.resource,
    entry.resourceId,
    entry.method,
    entry.path,
    entry.status,
    entry.ip,
    entry.userAgent,
    entry.detail === null || entry.detail === undefined ? null : JSON.stringify(entry.detail),
    at,
  ],
});

function auditFilters(filters: {
  username?: string;
  action?: string;
  resource?: string;
  startTime?: string;
  endTime?: string;
}): { where: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (filters.username) {
    clauses.push("username LIKE ? ESCAPE '\\\\'");
    params.push(`%${escapeLike(filters.username)}%`);
  }
  if (filters.action) {
    clauses.push('action = ?');
    params.push(filters.action);
  }
  if (filters.resource) {
    clauses.push('resource = ?');
    params.push(filters.resource);
  }
  if (filters.startTime) {
    clauses.push('created_at >= ?');
    params.push(filters.startTime);
  }
  if (filters.endTime) {
    clauses.push('created_at <= ?');
    params.push(filters.endTime);
  }
  return { where: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '', params };
}

export const sqlSelectAuditLogs = (
  filters: {
    username?: string;
    action?: string;
    resource?: string;
    startTime?: string;
    endTime?: string;
  },
  limit: number,
  offset: number,
): SqlFragment => {
  const { where, params } = auditFilters(filters);
  return {
    sql: `SELECT * FROM sys_audit_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`,
    params: [...params, limit, offset],
  };
};

export const sqlCountAuditLogs = (filters: {
  username?: string;
  action?: string;
  resource?: string;
  startTime?: string;
  endTime?: string;
}): SqlFragment => {
  const { where, params } = auditFilters(filters);
  return { sql: `SELECT COUNT(*) AS total FROM sys_audit_log ${where}`, params };
};
