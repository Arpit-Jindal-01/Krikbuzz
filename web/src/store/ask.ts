import { create } from 'zustand';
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
}

interface AskState {
  items: AskItem[];
  busy: boolean;
  ask: (matchId: string, question: string) => Promise<boolean>;
  retry: (matchId: string, id: number) => Promise<void>;
  clear: () => void;
}

let nextId = 1;

async function run(matchId: string, q: string) {
  return api<{ answer: string; receipts: number[]; refused: boolean; source: 'ai' | 'template' }>(`/api/matches/${matchId}/ask`, { body: { question: q } });
}

export const useAsk = create<AskState>((set, get) => ({
  items: [],
  busy: false,

  async ask(matchId, question) {
    if (get().busy) return false;
    const id = nextId++;
    set((s) => ({ busy: true, items: [...s.items, { id, question, status: 'thinking' }] }));
    await settle(set, matchId, id, question);
    return true;
  },

  async retry(matchId, id) {
    const item = get().items.find((i) => i.id === id);
    if (!item || get().busy) return;
    set((s) => ({ busy: true, items: s.items.map((i) => (i.id === id ? { ...i, status: 'thinking', error: undefined } : i)) }));
    await settle(set, matchId, id, item.question);
  },

  clear: () => set({ items: [] }),
}));

async function settle(set: (f: (s: AskState) => Partial<AskState>) => void, matchId: string, id: number, question: string) {
  try {
    const r = await run(matchId, question);
    set((s) => ({ busy: false, items: s.items.map((i) => (i.id === id ? { ...i, status: 'done', answer: r.answer, receipts: r.receipts, refused: r.refused, source: r.source } : i)) }));
  } catch (e) {
    const err = e as ApiError;
    const msg = err.status === 429 ? 'You are asking quickly. Give it a few seconds and try again.' : err.status === 0 ? "You're offline." : 'The assistant could not answer right now.';
    set((s) => ({ busy: false, items: s.items.map((i) => (i.id === id ? { ...i, status: 'error', error: msg } : i)) }));
  }
}
