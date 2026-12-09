import { z } from '@hono/zod-openapi';

export const loginSchema = z.object({
  username: z.string().min(1, '请输入用户名').max(64),
  password: z.string().min(1, '请输入密码').max(64),
});

export const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, '请输入原密码').max(64),
  newPassword: z.string().min(8, '新密码至少 8 位').max(64, '新密码最多 64 位'),
});

const usernameRule = z
  .string()
  .min(3, '用户名至少 3 位')
  .max(32, '用户名最多 32 位')
  .regex(/^[a-zA-Z0-9_]+$/, '用户名只能包含字母、数字与下划线');

export const createUserSchema = z.object({
  username: usernameRule,
  password: z.string().min(8, '密码至少 8 位').max(64),
  name: z.string().min(1, '请输入姓名').max(64),
  email: z.string().email('邮箱格式不正确').max(128).optional().or(z.literal('')),
  phone: z.string().max(32).optional(),
  roleIds: z.array(z.number().int().positive()).min(1, '至少选择一个角色'),
});

export const updateUserSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  email: z.string().email('邮箱格式不正确').max(128).nullable().optional().or(z.literal('')),
  phone: z.string().max(32).nullable().optional(),
  status: z.union([z.literal(0), z.literal(1)]).optional(),
  roleIds: z.array(z.number().int().positive()).min(1).optional(),
});

export const resetPasswordSchema = z.object({
  password: z.string().min(8, '密码至少 8 位').max(64),
});

export const createRoleSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(32)
    .regex(/^[a-z][a-z0-9_]*$/, '角色编码需以小写字母开头，可含数字与下划线'),
  name: z.string().min(1, '请输入角色名称').max(64),
  description: z.string().max(255).optional().nullable(),
  permissions: z.array(z.string()).default([]),
});

export const updateRoleSchema = z.object({
  name: z.string().min(1, '请输入角色名称').max(64),
  description: z.string().max(255).optional().nullable(),
  // 缺省表示保持原权限；如果默认成 []，只改名称的请求会把角色权限清空
  permissions: z.array(z.string()).optional(),
});

export const idParamSchema = z.object({
  id: z.string().regex(/^\d+$/, 'ID 必须为数字'),
});

export const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  keyword: z.string().optional(),
  status: z.coerce.number().int().min(0).max(1).optional(),
});

export const userSessionSchema = z.object({
  id: z.string(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  lastSeenAt: z.string(),
  current: z.boolean(),
});

export const sessionIdParamSchema = z.object({
  id: z.string().min(1).max(64),
});

export const revokeSessionsResultSchema = z.object({
  revoked: z.number(),
});

export const auditListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(200).optional(),
  username: z.string().optional(),
  action: z.string().optional(),
  resource: z.string().optional(),
  startTime: z.string().optional(),
  endTime: z.string().optional(),
});
