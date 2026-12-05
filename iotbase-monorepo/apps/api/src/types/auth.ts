/** 登录用户上下文 */
export interface AuthUser {
  id: number;
  username: string;
  name: string;
  roles: string[];
  permissions: string[];
  isSuperAdmin: boolean;
}
