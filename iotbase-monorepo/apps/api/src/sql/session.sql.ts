import type { SqlFragment } from '@iotbase/db';

export interface UserSessionRow {
  id: string;
  user_id: number;
  ip: string | null;
  user_agent: string | null;
  expires_at: string | null;
  created_at: string;
  last_seen_at: string;
  revoked_at: string | null;
}

export const sqlInsertUserSession = (input: {
  id: string;
  userId: number;
  ip: string | null;
  userAgent: string | null;
  expiresAt: string | null;
  at: string;
}): SqlFragment => ({
  sql: `INSERT INTO sys_user_session
        (id, user_id, ip, user_agent, expires_at, created_at, last_seen_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
  params: [input.id, input.userId, input.ip, input.userAgent, input.expiresAt, input.at, input.at],
});

export const sqlSelectUserSessions = (userId: number): SqlFragment => ({
  sql: `SELECT id, user_id, ip, user_agent, expires_at, created_at, last_seen_at, revoked_at
        FROM sys_user_session
        WHERE user_id = ? AND revoked_at IS NULL
          AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY last_seen_at DESC, created_at DESC`,
  params: [userId],
});

export const sqlSelectUserSession = (userId: number, id: string): SqlFragment => ({
  sql: `SELECT id, user_id, ip, user_agent, expires_at, created_at, last_seen_at, revoked_at
        FROM sys_user_session WHERE id = ? AND user_id = ?`,
  params: [id, userId],
});

export const sqlRevokeUserSession = (userId: number, id: string, at: string): SqlFragment => ({
  sql: `UPDATE sys_user_session SET revoked_at = ?, revoked_by = ?
        WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
  params: [at, userId, id, userId],
});

export const sqlRevokeOtherUserSessions = (
  userId: number,
  currentId: string | null,
  at: string,
): SqlFragment => {
  const params: unknown[] = [at, userId, userId];
  let extra = '';
  if (currentId) {
    extra = ' AND id <> ?';
    params.push(currentId);
  }
  return {
    sql: `UPDATE sys_user_session SET revoked_at = ?, revoked_by = ?
          WHERE user_id = ? AND revoked_at IS NULL${extra}`,
    params,
  };
};

export const sqlTouchUserSession = (id: string, at: string): SqlFragment => ({
  sql: 'UPDATE sys_user_session SET last_seen_at = ? WHERE id = ?',
  params: [at, id],
});

export const sqlDeleteExpiredSessions = (before: string): SqlFragment => ({
  sql: 'DELETE FROM sys_user_session WHERE (expires_at IS NOT NULL AND expires_at < ?) OR (revoked_at IS NOT NULL AND revoked_at < ?)',
  params: [before, before],
});
