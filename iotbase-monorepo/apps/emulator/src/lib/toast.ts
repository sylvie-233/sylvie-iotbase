import { create } from 'zustand';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastItem {
  id: number;
  type: ToastType;
  title: string;
  detail?: string;
}

interface ToastStore {
  toasts: ToastItem[];
  push: (type: ToastType, title: string, detail?: string) => void;
  dismiss: (id: number) => void;
}

let seq = 0;

export const useToastStore = create<ToastStore>((set, get) => ({
  toasts: [],
  push: (type, title, detail) => {
    const id = ++seq;
    set({ toasts: [...get().toasts.slice(-2), { id, type, title, detail }] });
    window.setTimeout(() => get().dismiss(id), 4200);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((item) => item.id !== id) }),
}));

export function toast(type: ToastType, title: string, detail?: string): void {
  useToastStore.getState().push(type, title, detail);
}
