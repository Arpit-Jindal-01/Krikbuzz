import { create } from 'zustand';
import { api, ApiError } from '../lib/api';
import type { Bucket, CrowdInfo, LeaderRow, MyPrediction, OverRef, PhaseMsg, ScoredMsg } from '../lib/types';
import { useAuth } from './auth';

export const sameOver = (a: OverRef | null | undefined, b: OverRef | null | undefined) =>
  !!a && !!b && a.cycle === b.cycle && a.innings === b.innings && a.over === b.over;

export interface Totals { total: number; scored: number; exact: number; adjacent: number; points: number; accuracy: number }

interface PredictState {
  matchId: string | null;
  /** The over currently accepting predictions (from the `phase` stream). */
  open: PhaseMsg | null;
  /** server clock minus client clock, so countdowns match the server's closesAt. */
  skew: number;
  mine: MyPrediction[];
  totals: Totals | null;
  /** Why the last submit failed; `retry` is true only when sending the same request again can succeed. */
  submitError: { message: string; retry: boolean } | null;
  crowd: CrowdInfo | null;
  board: { top: LeaderRow[]; me: LeaderRow | null; total: number } | null;
  /** previous rank per user, to draw movement arrows after a re-rank. */
  prevRank: Record<string, number>;
  result: ScoredMsg | null;
  submitting: boolean;

  reset: (matchId: string) => void;
  setSkew: (serverTime: number) => void;
  onPhase: (p: PhaseMsg) => void;
  onScored: (m: ScoredMsg) => void;
  onBoard: (top: LeaderRow[]) => void;
  loadAll: () => Promise<void>;
  loadMine: () => Promise<void>;
  loadCrowd: () => Promise<void>;
  loadBoard: () => Promise<void>;
  submit: (bucket: Bucket) => Promise<boolean>;
  clearResult: () => void;
  clearError: () => void;
}

export const useCountdownMs = (p: PhaseMsg | null, skew: number, now = Date.now()) =>
  p ? Math.max(0, p.closesAt! - (now + skew)) : 0;

export const usePredict = create<PredictState>((set, get) => ({
  matchId: null,
  open: null,
  skew: 0,
  mine: [],
  totals: null,
  submitError: null,
  crowd: null,
  board: null,
  prevRank: {},
  result: null,
  submitting: false,

  reset: (matchId) => set({ matchId, open: null, mine: [], totals: null, submitError: null, crowd: null, board: null, prevRank: {}, result: null }),
  setSkew: (serverTime) => set({ skew: serverTime - Date.now() }),

  onPhase(p) {
    const s = get();
    if (p.state === 'open') set({ open: p });
    else if (sameOver(s.open, p)) set({ open: null });
    if (p.state === 'locked') void get().loadCrowd();
  },

  onScored(m) {
    const me = useAuth.getState().user?.id;
    if (m.userId !== me) return;
    void get().loadMine();
    set((s) => ({
      result: m,
      mine: s.mine.map((p) => (sameOver(p, m) ? { ...p, points: m.points, actual: m.actual } : p)),
    }));
  },

  onBoard(top) {
    const prev: Record<string, number> = {};
    for (const r of get().board?.top ?? []) prev[r.userId] = r.rank;
    set((s) => ({ prevRank: prev, board: { top, me: s.board?.me ?? null, total: Math.max(s.board?.total ?? 0, top.length) } }));
    const me = useAuth.getState().user?.id;
    // The caller's own row may sit outside the pushed top-N: refresh it.
    if (me && !top.some((r) => r.userId === me)) void get().loadBoard();
    else if (me) set((s) => ({ board: s.board && { ...s.board, me: top.find((r) => r.userId === me) ?? s.board.me } }));
  },

  async loadAll() {
    await Promise.all([get().loadMine(), get().loadCrowd(), get().loadBoard()]);
  },
  async loadMine() {
    const id = get().matchId;
    if (!id || !useAuth.getState().token) return;
    try {
      const r = await api<{ predictions: MyPrediction[]; totals: Totals }>(`/api/matches/${id}/predictions/me?limit=100`);
      if (get().matchId === id) set({ mine: r.predictions, totals: r.totals });
    } catch { /* keep what we have */ }
  },
  async loadCrowd() {
    const id = get().matchId;
    if (!id) return;
    try {
      const r = await api<CrowdInfo>(`/api/matches/${id}/crowd`);
      if (get().matchId === id) set({ crowd: r });
    } catch { /* keep */ }
  },
  async loadBoard() {
    const id = get().matchId;
    if (!id) return;
    try {
      const r = await api<{ top: LeaderRow[]; me: LeaderRow | null; total: number }>(`/api/matches/${id}/leaderboard`);
      if (get().matchId !== id) return;
      const prev: Record<string, number> = {};
      for (const row of get().board?.top ?? []) prev[row.userId] = row.rank;
      set({ board: r, prevRank: prev });
    } catch { /* keep */ }
  },

  async submit(bucket) {
    const { open, matchId } = get();
    if (!open || !matchId || get().submitting) return false;
    if (!useAuth.getState().requireAuth('Sign in to lock in your prediction and climb the leaderboard.')) return false;
    set({ submitting: true, submitError: null });
    try {
      await api(`/api/matches/${matchId}/predictions`, { body: { innings: open.innings, over: open.over, bucket } });
      set((s) => ({
        mine: [{ cycle: open.cycle, innings: open.innings, over: open.over, bucket, points: null, actual: null, createdAt: new Date().toISOString() }, ...s.mine],
        totals: s.totals ? { ...s.totals, total: s.totals.total + 1 } : s.totals,
      }));
      void get().loadCrowd();
      return true;
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'duplicate_prediction') {
        // A repeated request (or a retry after a lost response): the first one counted. Show what the server has.
        await get().loadMine();
        return true;
      }
      const retry = err.status === 0 || err.status >= 500;
      const message =
        err.code === 'prediction_locked' ? 'Too late. This over has started and predictions are locked.'
        : err.code === 'not_upcoming_over' ? 'That over is no longer open for predictions.'
        : err.status === 0 ? "We couldn't reach the server, so your prediction was not saved. Check your connection and try again."
        : err.message || 'Your prediction could not be saved.';
      set({ submitError: { message, retry } });
      return false;
    } finally {
      set({ submitting: false });
    }
  },
  clearResult: () => set({ result: null }),
  clearError: () => set({ submitError: null }),
}));
