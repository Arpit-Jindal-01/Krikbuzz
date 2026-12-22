import { create } from 'zustand';
import { api } from '../lib/api';
import { loadSnapshot, saveSnapshot } from '../lib/offline';
import { recapOf, type Recap } from '../lib/derive';
import type { BallMsg } from '../lib/realtime';
import type { MatchMeta, PhaseMsg, Squads } from '../lib/types';

export interface InningsSummary {
  cycle: number;
  innings: number;
  headline: string;
  highlights: { kind: 'batting' | 'bowling' | 'turning_point'; text: string; receipts: number[]; source: 'ai' | 'template' }[];
}

export interface CommentaryI18n { en: string; hi?: string; hinglish?: string; source: 'ai' | 'template' }

interface MatchState {
  matchId: string;
  meta: MatchMeta | null;
  squads: Squads | null;
  /** Balls of the CURRENT cycle only, ascending by seq, no duplicates. */
  balls: BallMsg[];
  cycle: number | null;
  /** seq → commentary text in each language (updated in place by `commentary` messages). */
  commentary: Record<number, CommentaryI18n>;
  phase: PhaseMsg | null;
  summaries: InningsSummary[];
  loading: boolean;
  error: string | null;
  /** seq of the newest ball that arrived live (drives the entrance animation). */
  lastLiveSeq: number | null;
  recap: Recap | null;
  recapAt: number;
  /** Epoch ms of the saved copy being shown while offline; null when the data is live. */
  staleSince: number | null;
  /** Bumped to re-run the hydrate + connect effect after a load error. */
  attempt: number;
  retry: () => void;

  open: (matchId: string) => void;
  hydrate: () => Promise<number | null>;
  ingest: (b: BallMsg) => boolean;
  setCommentary: (seq: number, c: CommentaryI18n) => void;
  setPhase: (p: PhaseMsg) => void;
  setRecap: (missed: readonly BallMsg[], newMatch?: boolean) => void;
  dismissRecap: () => void;
  refreshMeta: () => Promise<void>;
  loadSummaries: () => Promise<void>;
}

const HISTORY_WINDOW = 600;

let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** Debounced: at most one IndexedDB write every 2s however fast balls arrive. */
function persist(get: () => MatchState) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const s = get();
    if (!s.meta || s.staleSince) return;
    void saveSnapshot({ matchId: s.matchId, meta: s.meta, squads: s.squads, balls: s.balls.slice(-HISTORY_WINDOW), cycle: s.cycle, savedAt: Date.now() });
  }, 2000);
}

export const useMatch = create<MatchState>((set, get) => ({
  matchId: 'demo',
  meta: null,
  squads: null,
  balls: [],
  cycle: null,
  commentary: {},
  phase: null,
  summaries: [],
  loading: true,
  error: null,
  lastLiveSeq: null,
  recap: null,
  recapAt: 0,
  staleSince: null,
  attempt: 0,
  retry: () => set((s) => ({ attempt: s.attempt + 1 })),

  open(matchId) {
    if (get().matchId === matchId && get().meta) return;
    set({ matchId, meta: null, squads: null, balls: [], cycle: null, commentary: {}, phase: null, summaries: [], loading: true, error: null, lastLiveSeq: null, recap: null });
  },

  /** REST snapshot. Returns the last seq held, which the WebSocket resumes from. */
  async hydrate() {
    const id = get().matchId;
    set({ loading: true, error: null });
    try {
      const { match, squads } = await api<{ match: MatchMeta; squads: Squads }>(`/api/matches/${id}`);
      const since = Math.max(0, match.lastSeq - HISTORY_WINDOW);
      const { balls } = await api<{ balls: BallMsg[] }>(`/api/matches/${id}/balls?since=${since}`);
      if (get().matchId !== id) return null;
      const mine = balls.filter((b) => b.cycle === match.cycle);
      const commentary: Record<number, CommentaryI18n> = {};
      for (const b of mine) if (b.commentary) commentary[b.seq] = { en: b.commentary.en, hi: b.commentary.hi, hinglish: b.commentary.hinglish, source: b.commentary.source };
      set({ meta: match, squads, balls: mine, cycle: match.cycle, commentary, loading: false, staleSince: null });
      persist(get);
      void get().loadSummaries();
      return mine.length ? mine[mine.length - 1].seq : balls.length ? balls[balls.length - 1].seq : match.lastSeq;
    } catch (e) {
      // Offline (or server down): fall back to the last saved copy so the scorecard still opens.
      const snap = await loadSnapshot(id);
      if (snap && get().matchId === id) {
        const commentary: Record<number, CommentaryI18n> = {};
        for (const b of snap.balls) if (b.commentary) commentary[b.seq] = { en: b.commentary.en, hi: b.commentary.hi, hinglish: b.commentary.hinglish, source: b.commentary.source };
        set({ meta: snap.meta, squads: snap.squads, balls: snap.balls, cycle: snap.cycle, commentary, loading: false, error: null, staleSince: snap.savedAt });
        return snap.balls.length ? snap.balls[snap.balls.length - 1].seq : snap.meta.lastSeq;
      }
      if (get().matchId === id) set({ loading: false, error: (e as Error).message || 'Could not load the match' });
      return null;
    }
  },

  /** Store first; animation is the caller's job afterwards. Returns false for duplicates/stale cycles. */
  ingest(b) {
    const s = get();
    if (b.matchId !== s.matchId) return false;
    if (s.cycle != null && b.cycle < s.cycle) return false;
    if (s.cycle != null && b.cycle > s.cycle) {
      // The demo match started a new loop: seq continues, the scoreboard restarts.
      set({ balls: [b], cycle: b.cycle, commentary: b.commentary ? { [b.seq]: { en: b.commentary.en, hi: b.commentary.hi, hinglish: b.commentary.hinglish, source: b.commentary.source } } : {} });
      void get().refreshMeta();
      return true;
    }
    const last = s.balls[s.balls.length - 1];
    if (last && b.seq <= last.seq) return false;
    const next: Partial<MatchState> = { balls: [...s.balls, b], cycle: b.cycle };
    if (b.commentary) next.commentary = { ...s.commentary, [b.seq]: { ...s.commentary[b.seq], en: b.commentary.en, hi: b.commentary.hi, hinglish: b.commentary.hinglish, source: b.commentary.source } };
    set({ ...next, staleSince: null });
    persist(get);
    return true;
  },

  setCommentary(seq, c) {
    set((s) => ({ commentary: { ...s.commentary, [seq]: { ...s.commentary[seq], ...c } } }));
  },
  setPhase: (phase) => set({ phase }),
  // A brief reconnect that cost a ball or two is not worth interrupting for.
  setRecap: (missed, newMatch = false) => {
    const r = recapOf(missed);
    if (r && (newMatch || r.balls >= 3 || r.wickets > 0 || r.sixes > 0)) set({ recap: newMatch ? { ...r, newMatch } : r, recapAt: Date.now() });
    else set({ recap: null });
  },
  dismissRecap: () => set({ recap: null }),

  async loadSummaries() {
    const id = get().matchId;
    try {
      const { summaries } = await api<{ summaries: InningsSummary[] }>(`/api/matches/${id}/summary`);
      if (get().matchId === id) set({ summaries });
    } catch {
      /* optional card: absence is fine */
    }
  },

  async refreshMeta() {
    const id = get().matchId;
    try {
      const { match, squads } = await api<{ match: MatchMeta; squads: Squads }>(`/api/matches/${id}`);
      if (get().matchId === id) set({ meta: match, squads });
    } catch {
      /* keep the old meta */
    }
  },
}));
