import { SignJWT, jwtVerify } from 'jose';
import type { AuthUser, LoginResult } from '@iotbase/types';
import { nowDateTime } from '@iotbase/utils';
import { cache, db } from '../clients.js';
import { env } from '../config/env.js';
import {
  sqlSelectAllPermissions,
  sqlSelectUserByUsername,
  sqlSelectUserById,
  sqlSelectUserRolesAndPermissions,
  sqlUpdateLastLogin,
  sqlUpdatePassword,
  type UserRow,
} from '../sql/auth.sql.js';
import { unauthorized } from '../utils/errors.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { auditService } from './audit.service.js';

const secretKey = new TextEncoder().encode(env.jwt.secret);
const AUTH_CACHE_TTL = 60;

interface RolePermissionRow {
  role_code: string;
  permission_code: string | null;
}

class AuthService {
  private async loadAuthUser(row: UserRow): Promise<AuthUser> {
    const fragment = sqlSelectUserRolesAndPermissions(row.id);
    const roleRows = await db.rows<RolePermissionRow>(fragment.sql, fragment.params);

    const roles = new Set<string>();
    const permissions = new Set<string>();
    for (const item of roleRows) {
      roles.add(item.role_code);
      if (item.permission_code) permissions.add(item.permission_code);
    }

    if (row.is_super_admin === 1) {
      const all = await db.rows<{ code: string }>(sqlSelectAllPermissions().sql);
      all.forEach((item) => permissions.add(item.code));
    }

    return {
      id: row.id,
      username: row.username,
      name: row.name,
      email: row.email,
      roles: [...roles],
      permissions: [...permissions].sort(),
      isSuperAdmin: row.is_super_admin === 1,
    };
  }

  async login(username: string, password: string, ip: string): Promise<LoginResult> {
    const fragment = sqlSelectUserByUsername(username.trim());
    const row = await db.first<UserRow>(fragment.sql, fragment.params);

    if (!row || row.status !== 1 || !(await verifyPassword(password, row.password_hash))) {
      await auditService.record({
        userId: row?.id ?? null,
        username: row?.username ?? username,
        action: 'auth.login_failed',
        resource: 'auth',
        resourceId: null,
        method: 'POST',
        path: '/api/auth/login',
        status: 401,
        ip,
        userAgent: null,
        detail: { reason: '凭证错误或账号停用' },
      });
      throw unauthorized('用户名或密码错误');
    }

    const user = await this.loadAuthUser(row);
    const token = await this.signToken(user);

    const loginFragment = sqlUpdateLastLogin(row.id, ip, nowDateTime());
    await db.execute(loginFragment.sql, loginFragment.params);
    await cache.setJson(`auth:user:${row.id}`, user, AUTH_CACHE_TTL);

    await auditService.record({
      userId: user.id,
      username: user.username,
      action: 'auth.login',
      resource: 'auth',
      resourceId: String(user.id),
      method: 'POST',
      path: '/api/auth/login',
      status: 200,
      ip,
      userAgent: null,
      detail: { username: user.username },
    });

    return { token, user };
  }

  async signToken(user: AuthUser): Promise<string> {
    return new SignJWT({ username: user.username, name: user.name })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(String(user.id))
      .setIssuedAt()
      .setExpirationTime(env.jwt.expiresIn)
      .sign(secretKey);
  }

  /** 校验 JWT，返回用户 ID */
  async verifyToken(token: string): Promise<number | null> {
    try {
      const { payload } = await jwtVerify(token, secretKey, { algorithms: ['HS256'] });
      const id = Number(payload.sub);
      return Number.isFinite(id) && id > 0 ? id : null;
    } catch {
      return null;
    }
  }

  async getAuthUser(userId: number): Promise<AuthUser | null> {
    const cached = await cache.getJson<AuthUser>(`auth:user:${userId}`);
    if (cached) return cached;

    const fragment = sqlSelectUserById(userId);
    const row = await db.first<UserRow>(fragment.sql, fragment.params);
    if (!row || row.status !== 1) return null;

    const user = await this.loadAuthUser(row);
    await cache.setJson(`auth:user:${userId}`, user, AUTH_CACHE_TTL);
    return user;
  }

  async invalidateUser(userId: number): Promise<void> {
    await cache.del(`auth:user:${userId}`);
  }

  async changePassword(userId: number, oldPassword: string, newPassword: string): Promise<void> {
    const fragment = sqlSelectUserById(userId);
    const row = await db.first<UserRow>(fragment.sql, fragment.params);
    if (!row) throw unauthorized('账号不存在');
    if (!(await verifyPassword(oldPassword, row.password_hash))) {
      throw unauthorized('原密码不正确');
    }
    const hash = await hashPassword(newPassword);
    const updateFragment = sqlUpdatePassword(userId, hash, nowDateTime());
    await db.execute(updateFragment.sql, updateFragment.params);
    await this.invalidateUser(userId);
  }
}

export const authService = new AuthService();
