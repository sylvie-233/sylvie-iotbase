import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { CornerDownLeft, ExternalLink, MonitorSmartphone, Search } from 'lucide-react';
import { navGroups } from './nav';
import { usePermission } from '@/components/auth/AuthProvider';
import { useBranding } from '@/hooks/useBranding';
import { emulatorUrl } from '@/lib/links';
import { clsx } from 'clsx';

interface PaletteItem {
  id: string;
  label: string;
  group: string;
  keywords: string;
  icon: ReactNode;
  external?: boolean;
  run: () => void;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const can = usePermission();
  const branding = useBranding();
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  const items = useMemo<PaletteItem[]>(() => {
    const result: PaletteItem[] = [];
    for (const group of navGroups) {
      for (const item of group.items) {
        if (item.disabled) continue;
        if (item.permission && !can(item.permission)) continue;
        if (item.to) {
          result.push({
            id: item.to,
            label: item.label,
            group: '页面',
            keywords: `${item.label} ${item.to} page`,
            icon: item.icon,
            run: () => {
              navigate(item.to!);
              onClose();
            },
          });
        } else if (item.href) {
          result.push({
            id: item.href,
            label: item.label,
            group: '外部',
            keywords: `${item.label} ${item.href} docs api`,
            icon: item.icon,
            external: true,
            run: () => {
              window.open(item.href, '_blank', 'noopener');
              onClose();
            },
          });
        }
      }
    }
    if (branding.features.emulator) {
      result.push({
        id: 'emulator',
        label: '打开设备模拟器',
        group: '工具',
        keywords: 'emulator 模拟器 device studio 虚拟设备',
        icon: <MonitorSmartphone size={16} strokeWidth={1.8} />,
        external: true,
        run: () => {
          window.open(emulatorUrl(), '_blank', 'noopener');
          onClose();
        },
      });
    }
    return result;
  }, [navigate, onClose, can, branding.features.emulator]);

  const filtered = query.trim()
    ? items.filter((item) => item.keywords.toLowerCase().includes(query.trim().toLowerCase()))
    : items;

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    setQuery('');
    setIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(timer);
      previousFocus.current?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    setIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      // 中文输入法组词时按 Enter / Esc 用于选词，不应触发导航或关闭
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setIndex((current) => (filtered.length ? (current + 1) % filtered.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setIndex((current) =>
          filtered.length ? (current - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (event.key === 'Enter') {
        event.preventDefault();
        filtered[index]?.run();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, filtered, index, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[85] flex items-start justify-center bg-ink-950/35 px-4 pt-[12vh]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="快速导航"
        className="w-full max-w-[560px] overflow-hidden rounded-md border border-mist-200 bg-white shadow-[0_24px_80px_rgba(7,21,33,0.25)]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-mist-200 px-4">
          <Search size={15} className="shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索页面或操作…"
            aria-label="搜索页面或操作"
            className="h-11 flex-1 bg-transparent text-[13px] text-ink-900 outline-none placeholder:text-slate-400"
          />
          <kbd className="rounded-[3px] border border-mist-200 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
            Esc
          </kbd>
        </div>

        <ul role="listbox" aria-label="导航结果" className="max-h-[340px] overflow-y-auto p-1.5">
          {filtered.length === 0 && (
            <li className="px-3 py-8 text-center text-[12px] text-slate-400">
              没有匹配的页面或操作
            </li>
          )}
          {filtered.map((item, itemIndex) => (
            <li key={item.id} role="option" aria-selected={itemIndex === index}>
              <button
                type="button"
                onMouseEnter={() => setIndex(itemIndex)}
                onClick={item.run}
                className={clsx(
                  'flex w-full items-center gap-2.5 rounded-xs px-2.5 py-2 text-left text-[13px] transition-colors',
                  itemIndex === index ? 'bg-teal-50 text-ink-900' : 'text-slate-700',
                )}
              >
                <span
                  className={clsx(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-xs border',
                    itemIndex === index
                      ? 'border-teal-100 bg-white text-teal-700'
                      : 'border-mist-200 bg-mist-50 text-slate-500',
                  )}
                >
                  {item.icon}
                </span>
                <span className="flex-1 truncate">{item.label}</span>
                <span className="rounded-[2px] border border-mist-200 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {item.group}
                </span>
                {item.external && <ExternalLink size={12} className="text-slate-400" />}
                {itemIndex === index && (
                  <CornerDownLeft size={12} className="text-teal-600" aria-hidden />
                )}
              </button>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-4 border-t border-mist-200 px-4 py-2 text-[10.5px] text-slate-400">
          <span className="flex items-center gap-1">
            <kbd className="rounded-[2px] border border-mist-200 px-1 font-mono">↑</kbd>
            <kbd className="rounded-[2px] border border-mist-200 px-1 font-mono">↓</kbd>
            选择
          </span>
          <span className="flex items-center gap-1">
            <kbd className="rounded-[2px] border border-mist-200 px-1 font-mono">Enter</kbd>
            打开
          </span>
          <span className="ml-auto">Ctrl / ⌘ + K 随时唤起</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
