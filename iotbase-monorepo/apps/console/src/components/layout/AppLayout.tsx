import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronRight, Radio, UserRound } from 'lucide-react';
import { BrandMark } from './BrandMark';
import { navGroups, pageTitles } from './nav';
import { useHealth } from '@/hooks/useHealth';
import { clsx } from 'clsx';

function Sidebar() {
  return (
    <aside className="sidebar-grid flex w-[232px] shrink-0 flex-col bg-ink-950 text-white">
      <div className="flex items-center gap-2.5 px-5 pb-5 pt-6">
        <BrandMark size={30} />
        <div className="leading-none">
          <div className="text-[15px] font-semibold tracking-tight text-white">iotbase</div>
          <div className="mt-1 text-[11px] tracking-wide text-white/45">物联网基础平台</div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-6">
        {navGroups.map((group) => (
          <div key={group.title} className="mb-5">
            <div className="px-2.5 pb-2 text-[11px] font-medium tracking-wide text-white/35">
              {group.title}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.label} className="relative">
                  {item.to ? (
                    <NavLink
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) =>
                        clsx(
                          'group flex items-center gap-2.5 rounded-xs px-2.5 py-2 text-[13px] transition-colors',
                          isActive
                            ? 'bg-white/[0.07] font-medium text-white'
                            : 'text-white/60 hover:bg-white/[0.04] hover:text-white/90',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && (
                            <span className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-teal-500" />
                          )}
                          <span className={isActive ? 'text-teal-500' : 'text-white/40 group-hover:text-white/60'}>
                            {item.icon}
                          </span>
                          <span>{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  ) : item.href ? (
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noreferrer"
                      className="group flex items-center gap-2.5 rounded-xs px-2.5 py-2 text-[13px] text-white/60 transition-colors hover:bg-white/[0.04] hover:text-white/90"
                    >
                      <span className="text-white/40 group-hover:text-white/60">{item.icon}</span>
                      <span>{item.label}</span>
                      <ChevronRight size={13} className="ml-auto text-white/25" />
                    </a>
                  ) : (
                    <div
                      aria-disabled="true"
                      className="flex cursor-not-allowed items-center gap-2.5 rounded-xs px-2.5 py-2 text-[13px] text-white/30"
                    >
                      <span className="text-white/20">{item.icon}</span>
                      <span>{item.label}</span>
                      <span className="ml-auto rounded-[2px] border border-white/10 px-1 py-px text-[10px] leading-none text-white/25">
                        建设
                      </span>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="flex items-center justify-between border-t border-white/[0.06] px-5 py-3">
        <span className="font-mono text-[11px] text-white/30">v0.1.0</span>
        <span className="flex items-center gap-1.5 text-[11px] text-white/30">
          <span className="status-dot bg-teal-500/80" />
          dev
        </span>
      </div>
    </aside>
  );
}

function Topbar() {
  const location = useLocation();
  const title = pageTitles[location.pathname] ?? '控制台';
  const { data } = useHealth();

  const health = !data
    ? { text: '检测中', dot: 'bg-slate-400' }
    : data.status === 'ok'
      ? { text: '服务正常', dot: 'bg-teal-500' }
      : { text: '部分服务异常', dot: 'bg-amber-500' };

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-mist-200 bg-white px-6">
      <div className="flex items-center gap-2 text-[13px]">
        <span className="text-slate-600">控制台</span>
        <ChevronRight size={13} className="text-slate-400" />
        <span className="font-medium text-ink-900">{title}</span>
      </div>

      <div className="flex items-center gap-5">
        <span className="flex items-center gap-1.5 text-[12px] text-slate-600">
          <Radio size={13} className="text-slate-400" />
          <span className="font-mono">MQTT :1883</span>
        </span>
        <span className="flex items-center gap-1.5 text-[12px] text-slate-600">
          <span className={`status-dot ${health.dot}`} />
          {health.text}
        </span>
        <span className="flex items-center gap-2 border-l border-mist-200 pl-5">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-mist-100 text-slate-600">
            <UserRound size={13} />
          </span>
          <span className="text-[12px] font-medium text-ink-900">管理员</span>
        </span>
      </div>
    </header>
  );
}

export function AppLayout() {
  return (
    <div className="flex h-full overflow-hidden">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1440px] px-6 py-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
