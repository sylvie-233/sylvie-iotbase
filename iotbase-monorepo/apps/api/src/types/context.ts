import type { AuthUser } from './auth.js';

export interface AppEnv {
  Variables: {
    requestId: string;
    user: AuthUser;
  };
}
