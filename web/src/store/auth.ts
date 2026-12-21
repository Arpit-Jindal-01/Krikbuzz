import { create } from 'zustand';
import { api, configureApi } from '../lib/api';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
  createdAt: string;
}

interface AuthState {
  token: string | null;
  user: User | null;
  /** 'unknown' until the stored token has been checked. */
  status: 'unknown' | 'authed' | 'anon' | 'guest';
  /** Set when a guest tries something that needs an account (predict, chat, ask). */
  prompt: string | null;
  continueAsGuest: () => void;
  /** Guest -> sign-in screen. */
  leaveGuest: () => void;
  /** True when signed in; otherwise opens the sign-in sheet with `reason` and returns false. */
  requireAuth: (reason: string) => boolean;
  dismissPrompt: () => void;
  init: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  setUser: (u: User) => void;
  logout: () => void;
}

const KEY = 'krik.token';
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const GUEST = 'krik.guest';
const readGuest = () => {
  try {
    return localStorage.getItem(GUEST) === '1';
  } catch {
    return false;
  }
};
const writeGuest = (on: boolean) => {
  try {
    if (on) localStorage.setItem(GUEST, '1');
    else localStorage.removeItem(GUEST);
  } catch {
    /* private mode */
  }
};
const write = (t: string | null) => {
  try {
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
};

export const useAuth = create<AuthState>((set, get) => ({
  token: read(),
  user: null,
  status: 'unknown',
  prompt: null,
  continueAsGuest() {
    writeGuest(true);
    set({ status: 'guest' });
  },
  leaveGuest() {
    writeGuest(false);
    set({ status: 'anon', prompt: null });
  },
  requireAuth(reason) {
    if (get().token) return true;
    set({ prompt: reason });
    return false;
  },
  dismissPrompt: () => set({ prompt: null }),
  async init() {
    if (!get().token) return set({ status: readGuest() ? 'guest' : 'anon' });
    try {
      const { user } = await api<{ user: User }>('/api/me');
      set({ user, status: 'authed' });
    } catch (e) {
      // Only a rejected token logs out; a flaky network keeps the session for later.
      if ((e as { status?: number }).status === 401) get().logout();
      else set({ status: get().token ? 'authed' : 'anon' });
    }
  },
  async login(email, password) {
    const r = await api<{ token: string; user: User }>('/api/auth/login', { body: { email, password } });
    write(r.token);
    writeGuest(false);
    set({ token: r.token, user: r.user, status: 'authed', prompt: null });
  },
  async signup(name, email, password) {
    const r = await api<{ token: string; user: User }>('/api/auth/signup', { body: { name, email, password } });
    write(r.token);
    writeGuest(false);
    set({ token: r.token, user: r.user, status: 'authed', prompt: null });
  },
  setUser: (user) => set({ user }),
  logout() {
    write(null);
    writeGuest(false);
    set({ token: null, user: null, status: 'anon', prompt: null });
  },
}));

configureApi({
  getToken: () => useAuth.getState().token,
  onUnauthorized: () => useAuth.getState().logout(),
});
