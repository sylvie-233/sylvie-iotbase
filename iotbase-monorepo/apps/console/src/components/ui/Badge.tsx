import { clsx } from 'clsx';
import type { ReactNode } from 'react';

type Tone = 'teal' | 'amber' | 'coral' | 'slate' | 'blue';

const toneClasses: Record<Tone, string> = {
  teal: 'border-teal-100 bg-teal-50 text-teal-700',
  amber: 'border-amber-100 bg-amber-100/50 text-amber-600',
  coral: 'border-coral-100 bg-coral-100/50 text-coral-600',
  slate: 'border-mist-200 bg-mist-50 text-slate-600',
  blue: 'border-ink-700/15 bg-ink-700/5 text-ink-700',
};

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[11px] leading-none',
        toneClasses[tone],
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      {icon && (
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-mist-200 bg-mist-50 text-slate-400">
          {icon}
        </span>
      )}
      <p className="mt-3 text-[13px] font-medium text-ink-900">{title}</p>
      {description && (
        <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-slate-600">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
