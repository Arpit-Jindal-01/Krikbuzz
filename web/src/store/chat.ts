import { create } from 'zustand';
import { api, ApiError } from '../lib/api';
import { useAuth } from './auth';

export type MsgReaction = 'like' | 'fire' | 'wow';
export interface SupporterTeam { id: string; name: string; short: string; color: string }
export interface ChatMsg {
  id: number;
  userId: string;
  name: string;
  text: string;
  ts: number;
  team: SupporterTeam | null;
  replyTo: number | null;
  replies: number;
  reactions: Record<MsgReaction, number>;
  mine: MsgReaction[];
  /** Local-only while the POST is in flight. */
  pending?: boolean;
}

export interface Topic { id: string; label: string; count: number }
export interface TopFan { rank: number; userId: string; name: string; team: SupporterTeam | null; contributions: number; points: number }
export interface ActiveFan { userId: string; name: string; team: SupporterTeam | null; online: boolean }
export interface Supporters { id: string; name: string; short: string; color: string; fans: number; messages: number }
export interface Zone { topics: Topic[]; topFans: TopFan[]; active: ActiveFan[]; supporters: Supporters[]; me: { favTeam: string | null } | null }
export interface SendError { message: string; /** ms until the rate limit clears, when that is the problem. */ retryAfterMs?: number }

interface ChatState {
  matchId: string | null;
  messages: ChatMsg[];
  replies: Record<number, ChatMsg[]>;
  topic: string | null;
  hasMore: boolean;
  loading: boolean;
  error: string | null;
  sending: boolean;
  sendError: SendError | null;
  /** Messages that arrived while the user was reading older ones. */
  unseen: number;
  zone: Zone | null;

  reset: (matchId: string) => void;
  load: () => Promise<void>;
  loadOlder: () => Promise<void>;
  setTopic: (t: string | null) => void;
  loadReplies: (id: number) => Promise<void>;
  loadZone: () => Promise<void>;
  setTeam: (teamId: string | null) => Promise<boolean>;
  onChat: (m: ChatMsg, mine: boolean) => void;
  onMessageReaction: (id: number, r: Record<MsgReaction, number>) => void;
  toggleReaction: (id: number, kind: MsgReaction) => Promise<void>;
  send: (text: string, me: { id: string; name: string } | null, replyTo?: number | null) => Promise<boolean>;
  clearSendError: () => void;
  clearUnseen: () => void;
  addUnseen: () => void;
}

const MAX_MESSAGES = 300;
let pendingId = 0;
const zero = (): Record<MsgReaction, number> => ({ like: 0, fire: 0, wow: 0 });
const byId = (list: ChatMsg[]) => [...new Map(list.map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id);
const patch = (list: ChatMsg[], id: number, f: (m: ChatMsg) => ChatMsg) => list.map((m) => (m.id === id ? f(m) : m));

export const useChat = create<ChatState>((set, get) => ({
  matchId: null,
  messages: [],
  replies: {},
  topic: null,
  hasMore: false,
  loading: false,
  error: null,
  sending: false,
  sendError: null,
  unseen: 0,
  zone: null,

  reset: (matchId) => set({ matchId, messages: [], replies: {}, topic: null, hasMore: false, loading: true, error: null, unseen: 0, zone: null, sendError: null }),

  async load() {
    const { matchId, topic } = get();
    if (!matchId) return;
    try {
      const q = `limit=40${topic ? `&topic=${encodeURIComponent(topic)}` : ''}`;
      const { messages } = await api<{ messages: ChatMsg[] }>(`/api/matches/${matchId}/chat?${q}`);
      if (get().matchId !== matchId || get().topic !== topic) return;
      // Keep anything that arrived over the socket while loading (unless a topic filter hides it).
      const live = topic ? [] : get().messages.filter((x) => !x.pending);
      set({ messages: byId([...messages, ...live]).slice(-MAX_MESSAGES), hasMore: messages.length >= 40, loading: false, error: null });
    } catch (e) {
      set({ loading: false, error: (e as ApiError).message });
    }
  },

  async loadOlder() {
    const { matchId, messages, topic, hasMore } = get();
    const first = messages.find((m) => m.id > 0);
    if (!matchId || !hasMore || !first) return;
    try {
      const { messages: older } = await api<{ messages: ChatMsg[] }>(`/api/matches/${matchId}/chat?limit=40&before=${first.id}${topic ? `&topic=${encodeURIComponent(topic)}` : ''}`);
      if (get().matchId !== matchId || get().topic !== topic) return;
      set((s) => ({ messages: byId([...older, ...s.messages]), hasMore: older.length >= 40 }));
    } catch { /* keep what we have */ }
  },

  setTopic(topic) {
    if (get().topic === topic) return;
    set({ topic, loading: true, messages: [], hasMore: false, unseen: 0 });
    void get().load();
  },

  async loadReplies(id) {
    const { matchId } = get();
    if (!matchId) return;
    try {
      const { messages } = await api<{ messages: ChatMsg[] }>(`/api/matches/${matchId}/chat/${id}/replies`);
      set((s) => ({ replies: { ...s.replies, [id]: byId([...messages, ...(s.replies[id] ?? []).filter((r) => r.pending)]) } }));
    } catch { /* thread stays collapsed */ }
  },

  async loadZone() {
    const { matchId } = get();
    if (!matchId) return;
    try {
      const zone = await api<Zone>(`/api/matches/${matchId}/fanzone`);
      if (get().matchId === matchId) set({ zone });
    } catch { /* keep the last good data */ }
  },

  async setTeam(teamId) {
    try {
      await api('/api/me/team', { method: 'PUT', body: { teamId } });
      set((s) => ({ zone: s.zone && { ...s.zone, me: { favTeam: teamId } } }));
      void get().loadZone();
      return true;
    } catch {
      return false;
    }
  },

  onChat(m, mine) {
    set((s) => {
      if (m.replyTo != null) {
        const thread = s.replies[m.replyTo];
        const dup = thread?.some((x) => x.id === m.id);
        return {
          messages: dup ? s.messages : patch(s.messages, m.replyTo, (p) => ({ ...p, replies: p.replies + 1 })),
          replies: thread && !dup ? { ...s.replies, [m.replyTo]: [...thread.filter((x) => !(mine && x.pending && x.text === m.text)), m] } : s.replies,
          unseen: s.unseen,
        };
      }
      if (s.topic) return s; // a filtered view only shows its own topic; the next load picks the message up
      if (s.messages.some((x) => x.id === m.id)) return s;
      // Our own message echoes back over the socket: replace the pending bubble instead of duplicating.
      const rest = mine ? s.messages.filter((x) => !(x.pending && x.text === m.text)) : s.messages;
      return { messages: [...rest, m].slice(-MAX_MESSAGES) };
    });
  },

  onMessageReaction(id, reactions) {
    const f = (m: ChatMsg) => ({ ...m, reactions });
    set((s) => ({ messages: patch(s.messages, id, f), replies: Object.fromEntries(Object.entries(s.replies).map(([k, v]) => [k, patch(v, id, f)])) }));
  },

  async toggleReaction(id, kind) {
    const { matchId } = get();
    if (!matchId || !useAuth.getState().requireAuth('Sign in to react to messages.')) return;
    const all = [...get().messages, ...Object.values(get().replies).flat()];
    const cur = all.find((m) => m.id === id);
    if (!cur) return;
    const apply = (on: boolean) => (m: ChatMsg): ChatMsg => ({ ...m, reactions: { ...m.reactions, [kind]: Math.max(0, m.reactions[kind] + (on ? 1 : -1)) }, mine: on ? [...m.mine, kind] : m.mine.filter((k) => k !== kind) });
    const run = (f: (m: ChatMsg) => ChatMsg) => set((s) => ({ messages: patch(s.messages, id, f), replies: Object.fromEntries(Object.entries(s.replies).map(([k, v]) => [k, patch(v, id, f)])) }));
    const was = cur.mine.includes(kind);
    run(apply(!was)); // optimistic; the server's counts arrive on the socket and settle it
    try {
      const r = await api<{ reactions: Record<MsgReaction, number>; mine: MsgReaction[] }>(`/api/matches/${matchId}/chat/${id}/reactions`, { body: { kind } });
      run((m) => ({ ...m, reactions: r.reactions, mine: r.mine }));
    } catch {
      run(apply(was));
    }
  },

  async send(text, me, replyTo = null) {
    const { matchId } = get();
    if (!matchId || get().sending) return false;
    if (!me || !useAuth.getState().requireAuth('Sign in to join the chat. You can keep reading as a guest.')) return false;
    const tmp: ChatMsg = { id: -(++pendingId), userId: me.id, name: me.name, text, ts: Date.now(), team: null, replyTo, replies: 0, reactions: zero(), mine: [], pending: true };
    const add = (s: ChatState) => (replyTo != null ? { replies: { ...s.replies, [replyTo]: [...(s.replies[replyTo] ?? []), tmp] } } : { messages: [...s.messages, tmp] });
    const drop = (s: ChatState) => ({ messages: s.messages.filter((x) => x.id !== tmp.id), replies: Object.fromEntries(Object.entries(s.replies).map(([k, v]) => [k, v.filter((x) => x.id !== tmp.id)])) });
    set((s) => ({ sending: true, sendError: null, ...add(s) }));
    try {
      const { message } = await api<{ message: ChatMsg }>(`/api/matches/${matchId}/chat`, { body: { text, replyTo } });
      set((s) => {
        const d = drop(s);
        if (message.replyTo != null) {
          const thread = d.replies[message.replyTo] ?? [];
          const has = thread.some((x) => x.id === message.id);
          return { sending: false, ...d, replies: { ...d.replies, [message.replyTo]: has ? thread : [...thread, message] }, messages: has ? d.messages : patch(d.messages, message.replyTo, (p) => ({ ...p, replies: p.replies + 1 })) };
        }
        return { sending: false, ...d, messages: d.messages.some((x) => x.id === message.id) ? d.messages : [...d.messages, message] };
      });
      void get().loadZone();
      return true;
    } catch (e) {
      const err = e as ApiError & { retryAfterMs?: number };
      set((s) => ({ sending: false, ...drop(s), sendError: sendError(err) }));
      return false;
    }
  },

  clearSendError: () => set({ sendError: null }),
  clearUnseen: () => set({ unseen: 0 }),
  addUnseen: () => set((s) => ({ unseen: s.unseen + 1 })),
}));

function sendError(err: ApiError & { retryAfterMs?: number }): SendError {
  if (err.status === 429) return { message: 'You are sending messages too fast (5 every 10 seconds). Wait a moment, then send again.', retryAfterMs: err.retryAfterMs ?? 5000 };
  if (err.code === 'message_blocked' || err.code === 'message_too_long' || err.code === 'reply_target_missing') return { message: err.message };
  if (err.status === 0) return { message: "You're offline. Your message is kept below. Send it when you're back." };
  return { message: "Message couldn't be sent. Try again." };
}
