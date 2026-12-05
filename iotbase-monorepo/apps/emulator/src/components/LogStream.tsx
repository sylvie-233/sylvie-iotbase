'use client';

import { ArrowDownLeft, ArrowUpRight, Radio } from 'lucide-react';
import clsx from 'clsx';
import type { TrafficEntry } from '@/lib/types';
import { formatTime, shortTopic } from '@/lib/format';

const dirMeta = {
  in: { icon: <ArrowDownLeft size={12} />, color: 'text-ice', chip: 'bg-ice/10 border-ice/25', label: '收' },
  out: { icon: <ArrowUpRight size={12} />, color: 'text-mint', chip: 'bg-mint/10 border-mint/25', label: '发' },
  sys: { icon: <Radio size={12} />, color: 'text-fog', chip: 'bg-white/5 border-white/10', label: '系统' },
} as const;

export function LogStream({ logs }: { logs: TrafficEntry[] }) {
  if (logs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-center">
        <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5 text-fog">
          <Radio size={16} />
        </span>
        <p className="mt-3 text-[12.5px] font-medium text-mist">还没有消息</p>
        <p className="mt-1 max-w-[240px] text-[11px] leading-relaxed text-fog">
          设备连接后，上报与指令收发会实时出现在这里。
        </p>
      </div>
    );
  }

  return (
    <ul className="space-y-1.5">
      {logs.map((entry) => {
        const meta = dirMeta[entry.dir];
        return (
          <li
            key={entry.id}
            className="rounded-lg border border-white/6 bg-black/20 px-2.5 py-2 transition-colors hover:border-white/12"
          >
            <div className="flex items-center gap-2">
              <span
                className={clsx(
                  'flex h-5 w-5 shrink-0 items-center justify-center rounded border',
                  meta.chip,
                  meta.color,
                )}
              >
                {meta.icon}
              </span>
              <span className="mono text-[10px] text-fog/70">{formatTime(entry.at)}</span>
              <span className="min-w-0 flex-1 truncate text-[11px] text-fog" title={entry.topic}>
                {shortTopic(entry.topic)}
              </span>
            </div>
            <p className="mt-1 break-words pl-7 font-mono text-[11px] leading-relaxed text-mist/85">
              {entry.text}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
