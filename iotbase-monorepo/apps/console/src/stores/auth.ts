import { create } from 'zustand';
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
    set({ token: null, user: null });
  },
}));
