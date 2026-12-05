import type { PermissionItem, RoleItem } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { cache, db } from '../clients.js';
import {
  sqlCountRoleUsers,
  sqlDeleteRole,
  sqlDeleteRolePermissions,
  sqlInsertRole,
  sqlInsertRolePermissions,
  sqlSelectAllPermissions,
  sqlSelectRoleById,
  sqlSelectRolePermissions,
  sqlSelectRoles,
  sqlUpdateRole,
  type PermissionRow,
  type RoleRow,
} from '../sql/auth.sql.js';
import { conflict, notFound } from '../utils/errors.js';

export interface RoleInput {
  code: string;
  name: string;
  description?: string | null;
  permissions: string[];
}

export interface RoleUpdateInput {
  name: string;
  description?: string | null;
  /** 缺省时保留原权限 */
  permissions?: string[];
}

function toRoleItem(row: RoleRow, permissions: string[]): RoleItem {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    isBuiltin: row.is_builtin === 1,
    permissions,
    userCount: row.user_count ?? 0,
  };
}

class RoleService {
  async list(): Promise<RoleItem[]> {
    const roles = await db.rows<RoleRow>(sqlSelectRoles().sql);
    const permissionFragment = sqlSelectRolePermissions(roles.map((role) => role.id));
    const permissionRows = await db.rows<{ role_id: number; code: string }>(
      permissionFragment.sql,
      permissionFragment.params,
    );
    const map = new Map<number, string[]>();
    for (const item of permissionRows) {
      const list = map.get(item.role_id) ?? [];
      list.push(item.code);
      map.set(item.role_id, list);
    }
    return roles.map((role) => toRoleItem(role, (map.get(role.id) ?? []).sort()));
  }

  async permissions(): Promise<PermissionItem[]> {
    const rows = await db.rows<PermissionRow>(sqlSelectAllPermissions().sql);
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      groupName: row.group_name,
      description: row.description,
    }));
  }

  async get(roleId: number): Promise<RoleItem> {
    const fragment = sqlSelectRoleById(roleId);
    const row = await db.first<RoleRow>(fragment.sql, fragment.params);
    if (!row) throw notFound('角色不存在');
    const permissionFragment = sqlSelectRolePermissions([roleId]);
    const permissionRows = await db.rows<{ role_id: number; code: string }>(
      permissionFragment.sql,
      permissionFragment.params,
    );
    return toRoleItem(
      row,
      permissionRows.map((item) => item.code),
    );
  }

  async create(input: RoleInput): Promise<RoleItem> {
    const at = nowDateTime();
    const insertFragment = sqlInsertRole(
      input.code,
      input.name,
      input.description ?? null,
      at,
    );
    try {
      const roleId = await db.transaction(async (conn) => {
        const [result] = await conn.query(insertFragment.sql, insertFragment.params);
        const id = (result as { insertId: number }).insertId;
        const permissionFragment = sqlInsertRolePermissions(id, input.permissions);
        await conn.query(permissionFragment.sql, permissionFragment.params);
        return id;
      });
      return this.get(roleId);
    } catch (error) {
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('角色编码已存在');
      }
      throw error;
    }
  }

  async update(roleId: number, input: RoleUpdateInput): Promise<RoleItem> {
    const existing = await db.first<RoleRow>(
      ...toArgs(sqlSelectRoleById(roleId)),
    );
    if (!existing) throw notFound('角色不存在');

    const at = nowDateTime();
    await db.transaction(async (conn) => {
      const updateFragment = sqlUpdateRole(roleId, input.name, input.description ?? null, at);
      await conn.query(updateFragment.sql, updateFragment.params);
      if (input.permissions) {
        const deleteFragment = sqlDeleteRolePermissions(roleId);
        await conn.query(deleteFragment.sql, deleteFragment.params);
        const insertFragment = sqlInsertRolePermissions(roleId, input.permissions);
        await conn.query(insertFragment.sql, insertFragment.params);
      }
    });
    // 角色权限变化后立即失效该角色下用户的鉴权缓存，避免撤销权限后仍有 60s 越权窗口
    await cache.delByPrefix('auth:user:');
    return this.get(roleId);
  }

  async remove(roleId: number): Promise<void> {
    const row = await db.first<RoleRow>(...toArgs(sqlSelectRoleById(roleId)));
    if (!row) throw notFound('角色不存在');
    if (row.is_builtin === 1) throw conflict('内置角色不能删除');
    const countRow = await db.first<{ total: number }>(
      ...toArgs(sqlCountRoleUsers(roleId)),
    );
    if ((countRow?.total ?? 0) > 0) throw conflict('角色下仍有用户，无法删除');

    await db.transaction(async (conn) => {
      const permissionFragment = sqlDeleteRolePermissions(roleId);
      await conn.query(permissionFragment.sql, permissionFragment.params);
      const roleFragment = sqlDeleteRole(roleId);
      await conn.query(roleFragment.sql, roleFragment.params);
    });
  }
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

export const roleService = new RoleService();
