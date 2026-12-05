import { create } from 'zustand';
import { mutate } from 'swr';
import type { AuthUser } from '@iotbase/types';
import { getToken, setToken } from '@/lib/api';

export type { AuthUser };

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  setSession: (token: string, user: AuthUser) => void;
  setUser: (user: AuthUser | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: getToken(),
  user: null,
  setSession: (token, user) => {
    setToken(token);
    set({ token, user });
  },
  setUser: (user) => set({ user }),
  logout: () => {
    setToken(null);
    // 清除 SWR 全局缓存，避免下一个登录账号短暂看到上一个账号的数据
    void mutate(() => true, undefined, { revalidate: false });
    set({ token: null, user: null });
  },
}));
