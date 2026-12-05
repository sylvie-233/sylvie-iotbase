'use client';

import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useToastStore } from '@/lib/toast';

const icons = {
  success: <CheckCircle2 size={16} className="text-mint" />,
  error: <XCircle size={16} className="text-rose" />,
  info: <Info size={16} className="text-ice" />,
} as const;

export function Toasts() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[90] flex w-[min(420px,calc(100vw-32px))] -translate-x-1/2 flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((item) => (
          <motion.div
            key={item.id}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-white/10 bg-[#0d1622]/95 px-3.5 py-3 shadow-[0_20px_50px_rgba(0,0,0,0.5)] backdrop-blur"
          >
            <span className="mt-0.5">{icons[item.type]}</span>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium text-mist">{item.title}</p>
              {item.detail && (
                <p className="mt-0.5 break-words text-[11px] leading-relaxed text-fog">
                  {item.detail}
                </p>
              )}
            </div>
            <button
              className="rounded p-0.5 text-fog/70 transition-colors hover:text-mist"
              onClick={() => dismiss(item.id)}
              aria-label="关闭提示"
            >
              <X size={13} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
