import type { AuthUser } from './auth.js';

export interface AppEnv {
  Variables: {
    requestId: string;
    user: AuthUser;
    /** JWT 会话 ID；API Key 或旧 Token 为空 */
    sessionId?: string;
  };
}
