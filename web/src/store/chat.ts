import { create } from 'zustand';
import { useAuth } from './auth';
import { api, ApiError } from '../lib/api';
import { useToasts } from './ui';

export interface ChatMsg {
  id: number;
  userId: string;
  name: string;
  text: string;
  ts: number;
  /** Local-only while the POST is in flight. */
  pending?: boolean;
}
export type ReactionKind = 'fire' | 'bolt' | 'wow';
export interface Burst { id: number; kind: ReactionKind; x: number }

interface ChatState {
  matchId: string | null;
  messages: ChatMsg[];
  loading: boolean;
  error: string | null;
  sending: boolean;
  /** Messages that arrived while the user was reading older ones. */
  unseen: number;
  bursts: Burst[];

  reset: (matchId: string) => void;
  load: () => Promise<void>;
  onChat: (m: ChatMsg, mine: boolean) => void;
  send: (text: string, me: { id: string; name: string } | null) => Promise<boolean>;
  clearUnseen: () => void;
  addUnseen: () => void;
  react: (kind: ReactionKind, n?: number) => void;
  onReactions: (c: Record<ReactionKind, number>) => void;
  dropBurst: (id: number) => void;
}

const MAX_MESSAGES = 200;
const MAX_BURSTS = 14;
let burstId = 0;
let pendingId = 0;

/** Taps are batched client-side: at most one POST per second. */
const tapped: Record<ReactionKind, number> = { fire: 0, bolt: 0, wow: 0 };
let tapTimer: ReturnType<typeof setTimeout> | null = null;

export const useChat = create<ChatState>((set, get) => ({
  matchId: null,
  messages: [],
  loading: false,
  error: null,
  sending: false,
  unseen: 0,
  bursts: [],

  reset: (matchId) => set({ matchId, messages: [], loading: true, error: null, unseen: 0, bursts: [] }),

  async load() {
    const { matchId } = get();
    if (!matchId) return;
    try {
      const { messages } = await api<{ messages: ChatMsg[] }>(`/api/matches/${matchId}/chat?limit=60`);
      if (get().matchId !== matchId) return;
      // Keep anything that arrived over the socket while loading.
      const byId = new Map<number, ChatMsg>();
      for (const m of [...messages, ...get().messages.filter((x) => !x.pending)]) byId.set(m.id, m);
      set({ messages: [...byId.values()].sort((a, b) => a.id - b.id).slice(-MAX_MESSAGES), loading: false, error: null });
    } catch (e) {
      set({ loading: false, error: (e as ApiError).message });
    }
  },

  onChat(m, mine) {
    set((s) => {
      if (s.messages.some((x) => x.id === m.id)) return s;
      // Our own message echoes back over the socket: replace the pending bubble instead of duplicating.
      const rest = mine ? s.messages.filter((x) => !(x.pending && x.text === m.text)) : s.messages;
      return { messages: [...rest, m].slice(-MAX_MESSAGES) };
    });
  },

  async send(text, me) {
    const { matchId } = get();
    if (!matchId || get().sending) return false;
    if (!me || !useAuth.getState().requireAuth('Sign in to join the chat. You can keep reading as a guest.')) return false;
    const tmp: ChatMsg = { id: -(++pendingId), userId: me.id, name: me.name, text, ts: Date.now(), pending: true };
    set((s) => ({ sending: true, messages: [...s.messages, tmp] }));
    try {
      const { message } = await api<{ message: ChatMsg }>(`/api/matches/${matchId}/chat`, { body: { text } });
      set((s) => {
        const without = s.messages.filter((x) => x.id !== tmp.id);
        return { sending: false, messages: without.some((x) => x.id === message.id) ? without : [...without, message] };
      });
      return true;
    } catch (e) {
      const err = e as ApiError;
      set((s) => ({ sending: false, messages: s.messages.filter((x) => x.id !== tmp.id) }));
      const toast = useToasts.getState().show;
      if (err.status === 429) toast('Slow down a little: 5 messages per 10 seconds.', 'info');
      else if (err.code === 'message_blocked') toast(err.message, 'error');
      else if (err.code === 'message_too_long') toast(err.message, 'error');
      else toast(err.status === 0 ? "You're offline. Message not sent." : 'Could not send. Try again.', 'error');
      return false;
    }
  },

  clearUnseen: () => set({ unseen: 0 }),
  addUnseen: () => set((s) => ({ unseen: s.unseen + 1 })),

  react(kind, n = 1) {
    if (!useAuth.getState().requireAuth('Sign in to send reactions.')) return;
    get().onReactions({ fire: 0, bolt: 0, wow: 0, [kind]: 1 } as Record<ReactionKind, number>);
    tapped[kind] += n;
    if (tapTimer) return;
    tapTimer = setTimeout(() => {
      tapTimer = null;
      const { matchId } = get();
      for (const k of Object.keys(tapped) as ReactionKind[]) {
        const c = Math.min(tapped[k], 20);
        tapped[k] = 0;
        if (matchId && c > 0) void api(`/api/matches/${matchId}/react`, { body: { kind: k, n: c } }).catch(() => undefined);
      }
    }, 1000);
  },

  /** Cut-first: bursts are decoration. Capped, and skipped entirely when motion is off or the tab is hidden. */
  onReactions(c) {
    if (typeof document !== 'undefined' && document.hidden) return;
    const add: Burst[] = [];
    for (const k of Object.keys(c) as ReactionKind[]) {
      for (let i = 0; i < Math.min(c[k] ?? 0, 4); i++) add.push({ id: ++burstId, kind: k, x: 8 + Math.random() * 84 });
    }
    if (add.length) set((s) => ({ bursts: [...s.bursts, ...add].slice(-MAX_BURSTS) }));
  },
  dropBurst: (id) => set((s) => ({ bursts: s.bursts.filter((b) => b.id !== id) })),
}));
