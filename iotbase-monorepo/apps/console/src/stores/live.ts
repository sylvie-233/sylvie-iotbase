import { create } from 'zustand';

export type LiveStatus = 'idle' | 'connecting' | 'open' | 'closed';

interface LiveState {
  status: LiveStatus;
  lastEventAt: number | null;
  setStatus: (status: LiveStatus) => void;
  markEvent: () => void;
}

export const useLiveStore = create<LiveState>((set) => ({
  status: 'idle',
  lastEventAt: null,
  setStatus: (status) => set({ status }),
  markEvent: () => set({ lastEventAt: Date.now() }),
}));
