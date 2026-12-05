import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore, type AuthUser } from '@/stores/auth';
import { apiRequest } from '@/lib/api';
import { BrandMark } from '@/components/layout/BrandMark';

function Splash() {
  return (
    <div className="flex h-full items-center justify-center bg-mist-50">
      <div className="flex flex-col items-center gap-3 text-slate-400">
        <BrandMark size={34} />
        <span className="text-[12px]">正在校验登录状态…</span>
      </div>
    </div>
  );
}

/** 应用启动时校验本地 Token 并拉取当前用户 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const logout = useAuthStore((state) => state.logout);
  const [checking, setChecking] = useState(Boolean(token && !user));

  useEffect(() => {
    const onUnauthorized = () => {
      logout();
    };
    window.addEventListener('iotbase:unauthorized', onUnauthorized);
    return () => window.removeEventListener('iotbase:unauthorized', onUnauthorized);
  }, [logout]);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setChecking(false);
      return;
    }
    if (user) {
      setChecking(false);
      return;
    }
    setChecking(true);
    apiRequest<AuthUser>('/auth/me')
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch(() => {
        if (!cancelled) logout();
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token, user, setUser, logout]);

  if (checking) return <Splash />;
  return <>{children}</>;
}

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const token = useAuthStore((state) => state.token);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (!token) {
      // 保留 query / hash，登录后可以回到带筛选条件的深链
      const from = `${location.pathname}${location.search}${location.hash}`;
      navigate('/login', { replace: true, state: { from } });
    }
  }, [token, navigate, location.pathname, location.search, location.hash]);

  if (!token) return null;
  return <>{children}</>;
}

export function usePermission() {
  const user = useAuthStore((state) => state.user);
  return (code: string) => Boolean(user?.isSuperAdmin || user?.permissions.includes(code));
}
