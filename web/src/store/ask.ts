import { create } from 'zustand';
import { useAuth } from './auth';
import { api, ApiError } from '../lib/api';

export interface AskItem {
  id: number;
  question: string;
  status: 'thinking' | 'done' | 'error';
  answer?: string;
  receipts?: number[];
  refused?: boolean;
  source?: 'ai' | 'template';
  error?: string;
  player?: string;
}

interface AskState {
  items: AskItem[];
  busy: boolean;
  /** Last player an answer was about: lets "and his strike rate?" resolve. */
  lastPlayer: string | null;
  /** A question queued by another screen (e.g. the scorecard); the Ask tab sends it on open. */
  pending: string | null;
  askAbout: (q: string) => void;
  takePending: () => string | null;
  ask: (matchId: string, question: string) => Promise<boolean>;
  retry: (matchId: string, id: number) => Promise<void>;
  clear: () => void;
}

let nextId = 1;

async function run(matchId: string, q: string, player: string | null) {
  return api<{ answer: string; receipts: number[]; refused: boolean; source: 'ai' | 'template'; player?: string }>(`/api/matches/${matchId}/ask`, { body: { question: q, ...(player ? { context: { player } } : {}) } });
}

export const useAsk = create<AskState>((set, get) => ({
  items: [],
  busy: false,
  lastPlayer: null,
  pending: null,
  askAbout: (q) => set({ pending: q }),
  takePending() {
    const q = get().pending;
    if (q) set({ pending: null });
    return q;
  },

  async ask(matchId, question) {
    if (get().busy) return false;
    if (!useAuth.getState().requireAuth('Sign in to ask a question about this match.')) return false;
    const id = nextId++;
    set((s) => ({ busy: true, items: [...s.items, { id, question, status: 'thinking' }] }));
    await settle(set, get, matchId, id, question);
    return true;
  },

  async retry(matchId, id) {
    const item = get().items.find((i) => i.id === id);
    if (!item || get().busy) return;
    set((s) => ({ busy: true, items: s.items.map((i) => (i.id === id ? { ...i, status: 'thinking', error: undefined } : i)) }));
    await settle(set, get, matchId, id, item.question);
  },

  clear: () => set({ items: [] }),
}));

async function settle(set: (f: (s: AskState) => Partial<AskState>) => void, get: () => AskState, matchId: string, id: number, question: string) {
  try {
    // A dropped request (phone switching networks, server restarting) usually works on a second try.
    const r = await run(matchId, question, get().lastPlayer).catch(async (e: unknown) => {
      if ((e as ApiError).status !== 0 || navigator.onLine === false) throw e;
      await new Promise((res) => setTimeout(res, 900));
      return run(matchId, question, get().lastPlayer);
    });
    set((s) => ({ busy: false, lastPlayer: r.player ?? s.lastPlayer, items: s.items.map((i) => (i.id === id ? { ...i, status: 'done', answer: r.answer, receipts: r.receipts, refused: r.refused, source: r.source } : i)) }));
  } catch (e) {
    const err = e as ApiError;
    const msg = err.status === 429 ? 'You are asking quickly. Give it a few seconds and try again.' : err.status === 0 ? (navigator.onLine === false ? "You're offline. Reconnect and tap retry." : "Couldn't reach the server. Tap retry.") : 'The assistant could not answer right now.';
    set((s) => ({ busy: false, items: s.items.map((i) => (i.id === id ? { ...i, status: 'error', error: msg } : i)) }));
  }
}
