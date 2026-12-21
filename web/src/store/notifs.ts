import { create } from 'zustand';
import { useToasts, useSettings } from './ui';

export type NotifKind = 'wicket' | 'boundary' | 'prediction' | 'rank' | 'match';
export interface Notif { id: number; kind: NotifKind; title: string; body: string; ts: number; read: boolean }

const KEY = 'krik.notifs';
const MAX = 100;

const load = (): Notif[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.slice(0, MAX) : [];
  } catch {
    return [];
  }
};
const save = (list: Notif[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full or blocked */
  }
};

interface State {
  items: Notif[];
  unread: number;
  push: (n: { kind: NotifKind; title: string; body: string; toast?: boolean }) => void;
  markAllRead: () => void;
  clear: () => void;
}

const allowed = (kind: NotifKind): boolean => {
  const s = useSettings.getState();
  if (kind === 'wicket') return s.notifyWickets;
  if (kind === 'boundary') return s.notifyBoundaries;
  if (kind === 'prediction' || kind === 'rank') return s.notifyPredictions;
  return true;
};

let nid = Date.now();
const initial = typeof localStorage !== 'undefined' ? load() : [];

export const useNotifs = create<State>((set, get) => ({
  items: initial,
  unread: initial.filter((n) => !n.read).length,
  push({ kind, title, body, toast }) {
    if (!allowed(kind)) return;
    const items = [{ id: ++nid, kind, title, body, ts: Date.now(), read: false }, ...get().items].slice(0, MAX);
    save(items);
    set({ items, unread: items.filter((n) => !n.read).length });
    if (toast) useToasts.getState().show(title, 'info');
  },
  markAllRead() {
    const items = get().items.map((n) => ({ ...n, read: true }));
    save(items);
    set({ items, unread: 0 });
  },
  clear() {
    save([]);
    set({ items: [], unread: 0 });
  },
}));
