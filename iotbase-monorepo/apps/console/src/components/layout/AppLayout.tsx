import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ChevronRight,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { navGroups, pageTitles, routePermission } from './nav';
import { usePermission } from '@/components/auth/AuthProvider';
import { useLiveStream } from '@/hooks/useLiveStream';
import { useLiveStore } from '@/stores/live';
import { UserMenu } from './UserMenu';
import { CommandPalette } from './CommandPalette';
import { useBranding } from '@/hooks/useBranding';
import { mqttPort } from '@/lib/links';
import { useHealth } from '@/hooks/useHealth';
import { ToastViewport } from '@/components/ui/Toast';
import { clsx } from 'clsx';

const COLLAPSE_KEY = 'iotbase_sidebar_collapsed';

function usePageTitle(): string {
  const location = useLocation();
  return (
    pageTitles[location.pathname] ??
    (location.pathname.startsWith('/products/')
      ? '物模型'
      : location.pathname.startsWith('/devices/')
        ? '设备详情'
        : location.pathname.startsWith('/scenes/')
          ? '数字孪生场景'
          : '控制台')
  );
}

function Sidebar({ collapsed, onCloseMobile }: { collapsed: boolean; onCloseMobile: () => void }) {
  const can = usePermission();
  const branding = useBranding();
  const visibleGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.permission || can(item.permission)),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <aside
      className={clsx(
        'sidebar-grid flex h-full shrink-0 flex-col bg-ink-950 text-white transition-[width] duration-200',
        collapsed ? 'w-[232px] lg:w-[68px]' : 'w-[232px]',
      )}
      aria-label="主导航"
    >
      <div
        className={clsx(
          'flex items-center gap-2.5 pb-5 pt-6',
          collapsed ? 'px-5 lg:justify-center lg:px-0' : 'px-5',
        )}
      >
        <BrandMark size={30} />
        <div className={clsx('leading-none', collapsed && 'lg:hidden')}>
          <div className="text-[15px] font-semibold tracking-tight text-white">
            {branding.shortName}
          </div>
          <div className="mt-1 text-[11px] tracking-wide text-white/45">{branding.tagline}</div>
        </div>
        <button
          className="ml-auto rounded-xs p-1 text-white/50 hover:bg-white/10 hover:text-white lg:hidden"
          onClick={onCloseMobile}
          aria-label="关闭导航"
        >
          <X size={16} />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-6">
        {visibleGroups.map((group) => (
          <div key={group.title} className="mb-5">
            <div
              className={clsx(
                'px-2.5 pb-2 text-[11px] font-medium tracking-wide text-white/35',
                collapsed && 'lg:hidden',
              )}
            >
              {group.title}
            </div>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.label} className="relative">
                  {item.to ? (
                    <NavLink
                      to={item.to}
                      end={item.to === '/' || item.to === '/alarms'}
                      title={item.label}
                      className={({ isActive }) =>
                        clsx(
                          'group flex items-center gap-2.5 rounded-xs px-2.5 py-2 text-[13px] transition-colors',
                          collapsed && 'lg:justify-center lg:px-0',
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
                          <span
                            className={clsx(
                              isActive
                                ? 'text-teal-500'
                                : 'text-white/40 group-hover:text-white/60',
                            )}
                          >
                            {item.icon}
                          </span>
                          <span className={clsx(collapsed && 'lg:hidden')}>{item.label}</span>
                        </>
                      )}
                    </NavLink>
                  ) : item.href ? (
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noreferrer"
                      title={item.label}
                      className={clsx(
                        'group flex items-center gap-2.5 rounded-xs px-2.5 py-2 text-[13px] text-white/60 transition-colors hover:bg-white/[0.04] hover:text-white/90',
                        collapsed && 'lg:justify-center lg:px-0',
                      )}
                    >
                      <span className="text-white/40 group-hover:text-white/60">{item.icon}</span>
                      <span className={clsx(collapsed && 'lg:hidden')}>{item.label}</span>
                      <ChevronRight
                        size={13}
                        className={clsx('ml-auto text-white/25', collapsed && 'lg:hidden')}
                      />
                    </a>
                  ) : (
                    <div
                      aria-disabled="true"
                      title={item.label}
                      className={clsx(
                        'flex cursor-not-allowed items-center gap-2.5 rounded-xs px-2.5 py-2 text-[13px] text-white/30',
                        collapsed && 'lg:justify-center lg:px-0',
                      )}
                    >
                      <span className="text-white/20">{item.icon}</span>
                      <span className={clsx(collapsed && 'lg:hidden')}>{item.label}</span>
                      <span
                        className={clsx(
                          'ml-auto rounded-[2px] border border-white/10 px-1 py-px text-[10px] leading-none text-white/25',
                          collapsed && 'lg:hidden',
                        )}
                      >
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

      <div
        className={clsx(
          'flex items-center justify-between border-t border-white/[0.06] px-5 py-3',
          collapsed && 'lg:justify-center lg:px-0',
        )}
      >
        <span className={clsx('font-mono text-[11px] text-white/30', collapsed && 'lg:hidden')}>
          v0.1.0
        </span>
        <span className="flex items-center gap-1.5 text-[11px] text-white/30" title="开发环境">
          <span className="status-dot bg-teal-500/80" />
          <span className={clsx(collapsed && 'lg:hidden')}>dev</span>
        </span>
      </div>
    </aside>
  );
}

function Topbar({
  title,
  collapsed,
  onToggleCollapse,
  onOpenMobile,
  onOpenPalette,
}: {
  title: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobile: () => void;
  onOpenPalette: () => void;
}) {
  const { data } = useHealth();
  const branding = useBranding();
  const liveStatus = useLiveStore((state) => state.status);

  const liveMeta =
    liveStatus === 'open'
      ? { text: '实时', dot: 'bg-teal-500 animate-pulse' }
      : liveStatus === 'connecting'
        ? { text: '连接中', dot: 'bg-amber-500' }
        : { text: '离线', dot: 'bg-slate-400' };

  const health = !data
    ? { text: '检测中', dot: 'bg-slate-400' }
    : data.status === 'ok'
      ? { text: '服务正常', dot: 'bg-teal-500' }
      : { text: '部分服务异常', dot: 'bg-amber-500' };

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-mist-200 bg-white px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-2 text-[13px]">
        <button
          className="rounded-xs p-1.5 text-slate-500 hover:bg-mist-50 hover:text-slate-700 lg:hidden"
          onClick={onOpenMobile}
          aria-label="打开导航"
        >
          <Menu size={16} />
        </button>
        <button
          className="hidden rounded-xs p-1.5 text-slate-400 hover:bg-mist-50 hover:text-slate-600 lg:inline-flex"
          onClick={onToggleCollapse}
          aria-label={collapsed ? '展开侧栏' : '收起侧栏'}
          title={`${collapsed ? '展开' : '收起'}侧栏（Ctrl/⌘ + B）`}
        >
          {collapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>
        <span className="hidden shrink-0 text-slate-600 sm:inline">控制台</span>
        <ChevronRight size={13} className="hidden shrink-0 text-slate-400 sm:block" />
        <span className="truncate font-medium text-ink-900">{title}</span>
      </div>

      <div className="flex shrink-0 items-center gap-3 lg:gap-5">
        <button
          type="button"
          className="hidden h-7 items-center gap-2 rounded-xs border border-mist-200 px-2.5 text-[12px] text-slate-400 transition-colors hover:border-mist-300 hover:text-slate-600 md:flex"
          onClick={onOpenPalette}
          aria-label="打开快速导航"
          title="快速导航（Ctrl/⌘ + K）"
        >
          <Search size={13} />
          <span>搜索页面…</span>
          <kbd className="rounded-[2px] border border-mist-200 bg-mist-50 px-1 font-mono text-[10px]">
            Ctrl K
          </kbd>
        </button>
        <span className="hidden items-center gap-1.5 text-[12px] text-slate-600 xl:flex">
          <Radio size={13} className="text-slate-400" />
          <span className="font-mono">MQTT :{mqttPort(branding.broker)}</span>
        </span>
        <span
          className="flex items-center gap-1.5 text-[12px] text-slate-600"
          title="实时事件流（设备状态 / 告警 / 遥测）"
        >
          <span className={`status-dot ${liveMeta.dot}`} />
          <span className="hidden sm:inline">{liveMeta.text}</span>
        </span>
        <span className="flex items-center gap-1.5 text-[12px] text-slate-600">
          <span className={`status-dot ${health.dot}`} />
          <span className="hidden sm:inline">{health.text}</span>
        </span>
        <UserMenu />
      </div>
    </header>
  );
}

function PermissionDenied({ required }: { required?: string }) {
  return (
    <div className="panel flex flex-col items-center justify-center px-6 py-16 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full border border-coral-100 bg-coral-100/40 text-coral-600">
        <ShieldAlert size={18} />
      </span>
      <p className="mt-3 text-[14px] font-medium text-ink-900">没有访问权限</p>
      <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-slate-600">
        当前账号缺少该页面所需的权限点
        {required ? `（${required}）` : ''}，请联系管理员在「角色权限」中授权。
      </p>
      <Link to="/" className="btn btn-ghost mt-4">
        返回平台概览
      </Link>
    </div>
  );
}

export function AppLayout() {
  const location = useLocation();
  const title = usePageTitle();
  const branding = useBranding();
  useLiveStream();
  const can = usePermission();
  const required = routePermission(location.pathname);
  const denied = Boolean(required && !can(required));
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== 'undefined' && localStorage.getItem(COLLAPSE_KEY) === '1',
  );
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? '1' : '0');
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    document.title = `${title} · ${branding.platformName} 控制台`;
  }, [title, branding.platformName]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();
      if (key === 'k') {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      } else if (key === 'b') {
        event.preventDefault();
        setCollapsed((value) => !value);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [mobileOpen]);

  return (
    <div className="flex h-full overflow-hidden">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-ink-950/45 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}
      <div
        className={clsx(
          'fixed inset-y-0 left-0 z-40 transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <Sidebar collapsed={collapsed} onCloseMobile={() => setMobileOpen(false)} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          title={title}
          collapsed={collapsed}
          onToggleCollapse={() => setCollapsed((value) => !value)}
          onOpenMobile={() => setMobileOpen(true)}
          onOpenPalette={() => setPaletteOpen(true)}
        />
        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1440px] px-4 py-5 lg:px-6 lg:py-6">
            {denied ? <PermissionDenied required={required} /> : <Outlet />}
          </div>
        </main>
      </div>
      <ToastViewport />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
