import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, KeyRound, ChevronDown, MonitorSmartphone, UserRound } from 'lucide-react';
import { useAuthStore } from '@/stores/auth';
import { apiRequest } from '@/lib/api';
import { ChangePasswordModal } from '@/components/auth/ChangePasswordModal';
import { SessionsModal } from '@/components/auth/SessionsModal';

export function UserMenu() {
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const displayName = user?.name ?? '未登录';
  const initial = displayName.slice(0, 1);

  async function handleLogout(): Promise<void> {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // 即使服务端撤销失败，也清理本地登录态
    } finally {
      logout();
      navigate('/login', { replace: true });
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        className="flex items-center gap-2 border-l border-mist-200 pl-5 text-left"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-ink-900 text-[11px] font-medium text-white">
          {initial}
        </span>
        <span>
          <span className="block text-[12px] font-medium leading-tight text-ink-900">
            {displayName}
          </span>
          <span className="block text-[10px] leading-tight text-slate-400">{user?.username}</span>
        </span>
        <ChevronDown size={13} className="text-slate-400" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-9 z-30 w-[168px] rounded-sm border border-mist-200 bg-white py-1 shadow-[0_10px_30px_rgba(7,21,33,0.12)]"
        >
          <div className="flex items-center gap-2 px-3 py-2 text-[11px] text-slate-400">
            <UserRound size={12} />
            {user?.isSuperAdmin ? '超级管理员' : (user?.roles[0] ?? '成员')}
          </div>
          <div className="my-1 border-t border-mist-100" />
          <button
            className="flex w-full items-center gap-2 px-3 py-2 text-[12px] text-ink-900 hover:bg-mist-50"
            onClick={() => {
              setOpen(false);
              setSessionsOpen(true);
            }}
          >
            <MonitorSmartphone size={13} className="text-slate-400" />
            登录设备
          </button>
          <button
            className="flex w-full items-center gap-2 px-3 py-2 text-[12px] text-ink-900 hover:bg-mist-50"
            onClick={() => {
              setOpen(false);
              setPasswordOpen(true);
            }}
          >
            <KeyRound size={13} className="text-slate-400" />
            修改密码
          </button>
          <button
            className="flex w-full items-center gap-2 px-3 py-2 text-[12px] text-coral-600 hover:bg-mist-50"
            onClick={() => {
              setOpen(false);
              void handleLogout();
            }}
          >
            <LogOut size={13} />
            退出登录
          </button>
        </div>
      )}

      <SessionsModal open={sessionsOpen} onClose={() => setSessionsOpen(false)} />
      <ChangePasswordModal open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </div>
  );
}
