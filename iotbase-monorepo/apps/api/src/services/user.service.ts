import type {
  AuthUser,
  CreateUserInput,
  Paginated,
  UpdateUserInput,
  UserItem,
} from '@iotbase/types';
import { buildPaginated, normalizePage, nowDateTime } from '@iotbase/utils';
import { db } from '../clients.js';
import {
  sqlCountUsers,
  sqlDeleteUserRoles,
  sqlInsertUser,
  sqlInsertUserRoles,
  sqlSelectUserById,
  sqlSelectRolesByIds,
  sqlSelectRolesByUserIds,
  sqlSelectUserByUsername,
  sqlSelectUsers,
  sqlUpdateUser,
  sqlUpdatePassword,
  type RoleBriefRow,
  type UserRow,
} from '../sql/auth.sql.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { hashPassword } from '../utils/password.js';
import { authService } from './auth.service.js';

export interface UserListQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  status?: number;
}

function toUserItem(row: UserRow, roles: UserItem['roles']): UserItem {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    email: row.email,
    phone: row.phone,
    status: row.status,
    isSuperAdmin: row.is_super_admin === 1,
    roles,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
  };
}

async function attachRoles(rows: UserRow[]): Promise<UserItem[]> {
  const roleRows = await db.rows<RoleBriefRow>(
    ...toArgs(sqlSelectRolesByUserIds(rows.map((row) => row.id))),
  );
  const roleMap = new Map<number, UserItem['roles']>();
  for (const item of roleRows) {
    const list = roleMap.get(item.user_id) ?? [];
    list.push({ id: item.role_id, code: item.code, name: item.name });
    roleMap.set(item.user_id, list);
  }
  return rows.map((row) => toUserItem(row, roleMap.get(row.id) ?? []));
}

function toArgs(fragment: { sql: string; params: unknown[] }): [string, unknown[]] {
  return [fragment.sql, fragment.params];
}

class UserService {
  async list(query: UserListQuery): Promise<Paginated<UserItem>> {
    const { page, pageSize, offset } = normalizePage(query);
    const listFragment = sqlSelectUsers(query.keyword, query.status, pageSize, offset);
    const countFragment = sqlCountUsers(query.keyword, query.status);
    const [rows, countRow] = await Promise.all([
      db.rows<UserRow>(listFragment.sql, listFragment.params),
      db.first<{ total: number }>(countFragment.sql, countFragment.params),
    ]);
    const list = await attachRoles(rows);
    return buildPaginated(list, countRow?.total ?? 0, page, pageSize);
  }

  async get(userId: number): Promise<UserItem> {
    const fragment = sqlSelectUserById(userId);
    const row = await db.first<UserRow>(fragment.sql, fragment.params);
    if (!row) throw notFound('用户不存在');
    const [item] = await attachRoles([row]);
    return item!;
  }

  /** 校验角色存在，并阻止非超级管理员把用户挂到内置管理员角色上（防止提权） */
  private async validateRoleIds(roleIds: number[], operator: AuthUser): Promise<void> {
    const unique = [...new Set(roleIds)];
    const fragment = sqlSelectRolesByIds(unique);
    const rows = await db.rows<{ id: number; code: string }>(fragment.sql, fragment.params);
    if (rows.length !== unique.length) throw badRequest('包含不存在的角色');
    if (!operator.isSuperAdmin && rows.some((row) => row.code === 'admin')) {
      throw forbidden('只有超级管理员可以分配管理员角色');
    }
  }

  async create(input: CreateUserInput, operator: AuthUser): Promise<UserItem> {
    if (input.roleIds.length === 0) {
      throw conflict('至少需要为用户分配一个角色');
    }
    await this.validateRoleIds(input.roleIds, operator);
    const existing = await db.first<UserRow>(
      ...toArgs(sqlSelectUserByUsername(input.username)),
    );
    if (existing) throw conflict('用户名已存在');

    const hash = await hashPassword(input.password);
    const at = nowDateTime();
    const insertFragment = sqlInsertUser(
      input.username,
      hash,
      input.name,
      input.email ?? null,
      input.phone ?? null,
      at,
    );

    let insertId: number;
    try {
      insertId = await db.transaction(async (conn) => {
        const [result] = await conn.query(insertFragment.sql, insertFragment.params);
        const id = (result as { insertId: number }).insertId;
        const rolesFragment = sqlInsertUserRoles(id, input.roleIds);
        await conn.query(rolesFragment.sql, rolesFragment.params);
        return id;
      });
    } catch (error) {
      // 并发创建同名用户时唯一索引会抛 1062，转成 409
      if ((error as { errno?: number }).errno === 1062) {
        throw conflict('用户名已存在');
      }
      throw error;
    }

    await authService.invalidateUser(insertId);
    return this.get(insertId);
  }

  async update(userId: number, input: UpdateUserInput, operator: AuthUser): Promise<UserItem> {
    const fragment = sqlSelectUserById(userId);
    const row = await db.first<UserRow>(fragment.sql, fragment.params);
    if (!row) throw notFound('用户不存在');

    if (row.is_super_admin === 1 && !operator.isSuperAdmin) {
      throw forbidden('只有超级管理员可以修改超级管理员账号');
    }
    if (userId === operator.id && input.status === 0) {
      throw conflict('不能停用当前登录账号');
    }
    if (input.roleIds && input.roleIds.length === 0) {
      throw conflict('至少需要为用户保留一个角色');
    }
    if (input.roleIds) {
      await this.validateRoleIds(input.roleIds, operator);
    }

    const at = nowDateTime();
    await db.transaction(async (conn) => {
      const updateFragment = sqlUpdateUser(userId, input, at);
      await conn.query(updateFragment.sql, updateFragment.params);
      if (input.roleIds) {
        const deleteFragment = sqlDeleteUserRoles(userId);
        await conn.query(deleteFragment.sql, deleteFragment.params);
        const insertFragment = sqlInsertUserRoles(userId, input.roleIds);
        await conn.query(insertFragment.sql, insertFragment.params);
      }
    });

    await authService.invalidateUser(userId);
    return this.get(userId);
  }

  async resetPassword(
    userId: number,
    newPassword: string,
    operator: AuthUser,
  ): Promise<void> {
    const fragment = sqlSelectUserById(userId);
    const row = await db.first<UserRow>(fragment.sql, fragment.params);
    if (!row) throw notFound('用户不存在');
    if (row.is_super_admin === 1 && !operator.isSuperAdmin) {
      throw forbidden('只有超级管理员可以重置超级管理员密码');
    }
    const hash = await hashPassword(newPassword);
    const updateFragment = sqlUpdatePassword(userId, hash, nowDateTime());
    await db.execute(updateFragment.sql, updateFragment.params);
    await authService.invalidateUser(userId);
  }

  /** 标记停用（软删除），审计日志保留历史 */
  async disable(userId: number, operator: AuthUser): Promise<void> {
    if (userId === operator.id) throw conflict('不能停用当前登录账号');
    await this.update(userId, { status: 0 }, operator);
  }
}

export const userService = new UserService();
