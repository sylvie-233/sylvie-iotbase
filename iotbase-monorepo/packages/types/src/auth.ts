/** 当前登录用户（含角色与权限点） */
export interface AuthUser {
  id: number;
  username: string;
  name: string;
  email: string | null;
  roles: string[];
  permissions: string[];
  isSuperAdmin: boolean;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface LoginResult {
  token: string;
  user: AuthUser;
}

/** 当前账号的登录会话（JWT jti） */
export interface UserSessionItem {
  id: string;
  ip: string | null;
  userAgent: string | null;
  expiresAt: string | null;
  createdAt: string;
  lastSeenAt: string;
  /** 是否为当前请求所使用的会话 */
  current: boolean;
}

export interface UserRoleBrief {
  id: number;
  code: string;
  name: string;
}

export interface UserItem {
  id: number;
  username: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: number;
  isSuperAdmin: boolean;
  roles: UserRoleBrief[];
  lastLoginAt: string | null;
  createdAt: string;
}

export interface CreateUserInput {
  username: string;
  password: string;
  name: string;
  email?: string;
  phone?: string;
  roleIds: number[];
}

export interface UpdateUserInput {
  name?: string;
  email?: string | null;
  phone?: string | null;
  status?: number;
  roleIds?: number[];
}

export interface RoleItem {
  id: number;
  code: string;
  name: string;
  description: string | null;
  isBuiltin: boolean;
  permissions: string[];
  userCount: number;
}

export interface PermissionItem {
  id: number;
  code: string;
  name: string;
  groupName: string;
  description: string | null;
}

export interface AuditLogItem {
  id: number;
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
  createdAt: string;
}
