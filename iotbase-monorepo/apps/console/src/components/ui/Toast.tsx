import { create } from 'zustand';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';

export type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
}

interface ToastState {
  toasts: ToastItem[];
  push: (message: string, type?: ToastType) => void;
  dismiss: (id: number) => void;
}

let toastId = 0;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  push: (message, type = 'success') => {
    const id = ++toastId;
    set({ toasts: [...get().toasts, { id, type, message }] });
    window.setTimeout(() => get().dismiss(id), 3600);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((item) => item.id !== id) }),
}));

export function toast(message: string, type: ToastType = 'success'): void {
  useToastStore.getState().push(message, type);
}

const iconMap = {
  success: <CheckCircle2 size={15} className="text-teal-600" />,
  error: <XCircle size={15} className="text-coral-600" />,
  info: <Info size={15} className="text-slate-600" />,
} as const;

export function ToastViewport() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  if (toasts.length === 0) return null;

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-5 right-5 z-[80] flex w-[320px] flex-col gap-2"
    >
      {toasts.map((item) => (
        <div
          key={item.id}
          className={clsx(
            'pointer-events-auto flex items-start gap-2.5 rounded-sm border bg-white px-3.5 py-3 shadow-[0_8px_24px_rgba(7,21,33,0.08)]',
            item.type === 'success' && 'border-teal-100',
            item.type === 'error' && 'border-coral-100',
            item.type === 'info' && 'border-mist-200',
          )}
        >
          <span className="mt-0.5">{iconMap[item.type]}</span>
          <span className="flex-1 text-[12px] leading-relaxed text-ink-900">{item.message}</span>
          <button
            className="rounded-xs p-0.5 text-slate-400 hover:text-slate-600"
            onClick={() => dismiss(item.id)}
            aria-label="关闭提示"
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
