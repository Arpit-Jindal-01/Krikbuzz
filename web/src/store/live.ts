import { create } from 'zustand';
import type { BallMsg, ConnStatus } from '../lib/realtime';

interface LiveState {
  status: ConnStatus;
  /** Set briefly after reconnecting so the banner can say "You're back!". */
  justRecovered: boolean;
  viewers: number;
  lastBall: BallMsg | null;
  setStatus: (s: ConnStatus) => void;
  setViewers: (n: number) => void;
  setLastBall: (b: BallMsg) => void;
  clearRecovered: () => void;
}

export const useLive = create<LiveState>((set, get) => ({
  status: 'connecting',
  justRecovered: false,
  viewers: 0,
  lastBall: null,
  setStatus(status) {
    const prev = get().status;
    const wasDown = prev === 'reconnecting' || prev === 'offline';
    set({ status, justRecovered: status === 'online' && wasDown ? true : status === 'online' ? get().justRecovered : false });
  },
  setViewers: (viewers) => set({ viewers }),
  setLastBall: (lastBall) => set({ lastBall }),
  clearRecovered: () => set({ justRecovered: false }),
}));
