import { randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { AuthUser, LoginResult, UserSessionItem } from '@iotbase/types';
import { formatDateTime, nowDateTime } from '@iotbase/utils';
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
import {
  sqlInsertUserSession,
  sqlRevokeOtherUserSessions,
  sqlRevokeUserSession,
  sqlSelectUserSession,
  sqlSelectUserSessions,
  sqlTouchUserSession,
  type UserSessionRow,
} from '../sql/session.sql.js';
import { unauthorized } from '../utils/errors.js';
import { moduleLogger } from '../utils/logger.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { auditService } from './audit.service.js';

const log = moduleLogger('auth');
const secretKey = new TextEncoder().encode(env.jwt.secret);
const AUTH_CACHE_TTL = 60;
const SESSION_TOUCH_TTL = 300;

function durationMs(value: string): number {
  const match = /^(\d+)\s*(s|m|h|d)$/i.exec(value.trim());
  if (!match) return 12 * 3600_000;
  const amount = Number(match[1]);
  const unit = (match[2] ?? 'h').toLowerCase();
  const multipliers: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return amount * (multipliers[unit] ?? 3_600_000);
}

function sessionExpiresAt(): string {
  return formatDateTime(Date.now() + durationMs(env.jwt.expiresIn));
}

function sessionTtlSeconds(expiresAt: string | null): number {
  if (!expiresAt) return 7 * 24 * 3600;
  const until = Date.parse(expiresAt.replace(' ', 'T'));
  if (!Number.isFinite(until)) return 7 * 24 * 3600;
  return Math.max(60, Math.ceil((until - Date.now()) / 1000));
}

function toSessionItem(row: UserSessionRow, currentId: string | null): UserSessionItem {
  return {
    id: row.id,
    ip: row.ip,
    userAgent: row.user_agent,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    current: Boolean(currentId && row.id === currentId),
  };
}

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

  async login(
    username: string,
    password: string,
    ip: string,
    userAgent: string | null = null,
  ): Promise<LoginResult> {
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
    const sessionId = randomUUID();
    const token = await this.signToken(user, sessionId);
    const at = nowDateTime();
    const sessionFragment = sqlInsertUserSession({
      id: sessionId,
      userId: user.id,
      ip,
      userAgent: userAgent?.slice(0, 255) ?? null,
      expiresAt: sessionExpiresAt(),
      at,
    });
    try {
      await db.execute(sessionFragment.sql, sessionFragment.params);
    } catch (error) {
      // 会话记录失败不应阻断登录；吊销能力会退化为不可用，下次登录仍会重建
      log.warn({ err: error, userId: user.id }, '写入登录会话失败');
    }

    const loginFragment = sqlUpdateLastLogin(row.id, ip, at);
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

  async signToken(user: AuthUser, sessionId?: string): Promise<string> {
    const token = new SignJWT({ username: user.username, name: user.name })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(String(user.id))
      .setIssuedAt()
      .setExpirationTime(env.jwt.expiresIn);
    if (sessionId) token.setJti(sessionId);
    return token.sign(secretKey);
  }

  /** 校验 JWT，返回用户 ID 与会话 jti（旧 Token 可能没有 jti） */
  async verifyToken(token: string): Promise<{ userId: number; sessionId: string | null } | null> {
    try {
      const { payload } = await jwtVerify(token, secretKey, { algorithms: ['HS256'] });
      const id = Number(payload.sub);
      if (!Number.isFinite(id) || id <= 0) return null;
      return {
        userId: id,
        sessionId: typeof payload.jti === 'string' && payload.jti ? payload.jti : null,
      };
    } catch {
      return null;
    }
  }

  async isSessionRevoked(sessionId: string): Promise<boolean> {
    return (await cache.get(`auth:session:revoked:${sessionId}`)) !== null;
  }

  /** 每 5 分钟最多更新一次会话活跃时间，避免每个请求都写 MySQL */
  async touchSession(sessionId: string): Promise<void> {
    const key = `auth:session:touch:${sessionId}`;
    try {
      if (await cache.get(key)) return;
      await cache.set(key, '1', SESSION_TOUCH_TTL);
      const fragment = sqlTouchUserSession(sessionId, nowDateTime());
      await db.execute(fragment.sql, fragment.params);
    } catch (error) {
      log.warn({ err: error, sessionId }, '更新会话活跃时间失败');
    }
  }

  async listSessions(userId: number, currentId: string | null): Promise<UserSessionItem[]> {
    const fragment = sqlSelectUserSessions(userId);
    const rows = await db.rows<UserSessionRow>(fragment.sql, fragment.params);
    return rows.map((row) => toSessionItem(row, currentId));
  }

  private async markRevoked(sessionId: string, expiresAt: string | null): Promise<void> {
    await cache.set(`auth:session:revoked:${sessionId}`, '1', sessionTtlSeconds(expiresAt));
  }

  async revokeSession(userId: number, sessionId: string): Promise<void> {
    const lookup = sqlSelectUserSession(userId, sessionId);
    const row = await db.first<UserSessionRow>(lookup.sql, lookup.params);
    if (!row || row.revoked_at) return;
    const fragment = sqlRevokeUserSession(userId, sessionId, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    await this.markRevoked(sessionId, row.expires_at);
  }

  async revokeOtherSessions(userId: number, currentId: string | null): Promise<number> {
    const listFragment = sqlSelectUserSessions(userId);
    const rows = await db.rows<UserSessionRow>(listFragment.sql, listFragment.params);
    const others = rows.filter((row) => !currentId || row.id !== currentId);
    if (others.length === 0) return 0;
    const fragment = sqlRevokeOtherUserSessions(userId, currentId, nowDateTime());
    await db.execute(fragment.sql, fragment.params);
    await Promise.all(others.map((row) => this.markRevoked(row.id, row.expires_at)));
    return others.length;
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
