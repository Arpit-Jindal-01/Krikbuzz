import { create } from 'zustand';
import type { BallMsg, ConnStatus } from '../lib/realtime';

interface LiveState {
  status: ConnStatus;
  /** Set briefly after reconnecting so the banner can say "You're back!". */
  justRecovered: boolean;
  /** Connected AND caught up on every ball bowled so far. */
  synced: boolean;
  viewers: number;
  lastBall: BallMsg | null;
  setStatus: (s: ConnStatus) => void;
  setSynced: (v: boolean) => void;
  setViewers: (n: number) => void;
  setLastBall: (b: BallMsg) => void;
  clearRecovered: () => void;
}

export const useLive = create<LiveState>((set, get) => ({
  status: 'connecting',
  justRecovered: false,
  synced: false,
  viewers: 0,
  lastBall: null,
  setStatus(status) {
    const prev = get().status;
    const wasDown = prev === 'reconnecting' || prev === 'offline';
    set({ status, synced: status === 'online' && get().synced, justRecovered: status === 'online' && wasDown ? true : status === 'online' ? get().justRecovered : false });
  },
  setSynced: (synced) => set({ synced }),
  setViewers: (viewers) => set({ viewers }),
  setLastBall: (lastBall) => set({ lastBall }),
  clearRecovered: () => set({ justRecovered: false }),
}));
