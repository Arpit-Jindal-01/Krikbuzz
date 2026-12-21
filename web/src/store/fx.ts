import { create } from 'zustand';
import type { Celebration } from '../lib/derive';
import { useSettings } from './ui';

export interface Fx { id: number; kind: Celebration }

interface FxState {
  current: Fx | null;
  queue: Fx[];
  enqueue: (kind: Celebration) => void;
  next: () => void;
}

const MAX_QUEUED = 2;
let id = 0;

export const prefersReducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Effects play one at a time; a burst keeps at most 2 waiting so we never fall behind the match. */
export const useFx = create<FxState>((set, get) => ({
  current: null,
  queue: [],
  enqueue(kind) {
    const { lite } = useSettings.getState();
    if (lite || prefersReducedMotion() || (typeof document !== 'undefined' && document.hidden)) return;
    const fx = { id: ++id, kind };
    const s = get();
    if (!s.current) return set({ current: fx });
    if (s.queue.length >= MAX_QUEUED) return;
    set({ queue: [...s.queue, fx] });
  },
  next() {
    const [head, ...rest] = get().queue;
    set({ current: head ?? null, queue: rest });
  },
}));

export function vibrateFor(kind: Celebration) {
  const { vibration } = useSettings.getState();
  if (!vibration || prefersReducedMotion() || typeof navigator === 'undefined' || !navigator.vibrate) return;
  navigator.vibrate(kind === 'wicket' ? [60, 40, 120] : kind === 'six' ? [40, 30, 40] : 30);
}
