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
  status: 'unknown' | 'authed' | 'anon';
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
  async init() {
    if (!get().token) return set({ status: 'anon' });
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
    set({ token: r.token, user: r.user, status: 'authed' });
  },
  async signup(name, email, password) {
    const r = await api<{ token: string; user: User }>('/api/auth/signup', { body: { name, email, password } });
    write(r.token);
    set({ token: r.token, user: r.user, status: 'authed' });
  },
  setUser: (user) => set({ user }),
  logout() {
    write(null);
    set({ token: null, user: null, status: 'anon' });
  },
}));

configureApi({
  getToken: () => useAuth.getState().token,
  onUnauthorized: () => useAuth.getState().logout(),
});
