import { create } from 'zustand';
import { useAuth } from './auth';
import { api, ApiError } from '../lib/api';

export interface Achievement { id: string; title: string; description: string; unlocked: boolean }
export interface HistoryItem { matchId: string; cycle: number; innings: number; over: number; bucket: string; points: number; at: number }
export interface MyStats {
  points: number; rank: number | null; fans: number; accuracy: number; scored: number; exact: number; adjacent: number;
  predictions: number; matches: number; bestStreak: number; history: HistoryItem[]; achievements: Achievement[];
}

interface State {
  stats: MyStats | null;
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
  reset: () => void;
}

export const useStats = create<State>((set) => ({
  stats: null,
  loading: false,
  error: null,
  async load() {
    if (!useAuth.getState().token) return set({ stats: null, loading: false });
    set({ loading: true });
    try {
      const { stats } = await api<{ stats: MyStats }>('/api/me/stats');
      set({ stats, loading: false, error: null });
    } catch (e) {
      set({ loading: false, error: (e as ApiError).message });
    }
  },
  reset: () => set({ stats: null, error: null, loading: false }),
}));
