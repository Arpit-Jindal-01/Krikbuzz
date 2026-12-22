import { create } from 'zustand';

export type Tab = 'home' | 'live' | 'predict' | 'fans' | 'ask';
export type SubScreen = 'profile' | 'notifications' | 'settings' | 'scorecard' | 'commentary' | 'leaderboard' | 'realMatch' | 'schedule' | 'player' | 'search';

interface NavState {
  tab: Tab;
  stacks: Record<Tab, SubScreen[]>;
  visited: Tab[];
  /** One-shot hint for the next screen to open: a Live sub-tab or a Predict tab. */
  intent: { liveSub?: 'info' | 'live' | 'scorecard' | 'squads' | 'overs' | 'graphs' | 'highlights' | 'commentary' | 'points' | 'news'; predictTab?: 'arena' | 'board' | 'history' };
  setIntent: (i: NavState['intent']) => void;
  /** The Live Match Centre sub-tab currently shown (celebrations only play on 'live'). */
  liveSub: string;
  setLiveSub: (s: string) => void;
  /** The player whose profile is open (set by openPlayer). */
  playerId: number | null;
  openPlayer: (id: number) => void;
  go: (t: Tab) => void;
  push: (s: SubScreen) => void;
  pop: () => void;
  reset: () => void;
}

const emptyStacks = (): Record<Tab, SubScreen[]> => ({ home: [], live: [], predict: [], fans: [], ask: [] });

export const useNav = create<NavState>((set) => ({
  tab: 'home',
  stacks: emptyStacks(),
  visited: ['home'],
  intent: {},
  setIntent: (intent) => set({ intent }),
  liveSub: 'live',
  setLiveSub: (liveSub) => set({ liveSub }),
  playerId: null,
  openPlayer: (id) => set((s) => ({ playerId: id, stacks: { ...s.stacks, [s.tab]: [...s.stacks[s.tab], 'player'] } })),
  go: (tab) => set((s) => ({ tab, visited: s.visited.includes(tab) ? s.visited : [...s.visited, tab] })),
  push: (sub) => set((s) => ({ stacks: { ...s.stacks, [s.tab]: [...s.stacks[s.tab], sub] } })),
  pop: () => set((s) => ({ stacks: { ...s.stacks, [s.tab]: s.stacks[s.tab].slice(0, -1) } })),
  reset: () => set({ tab: 'home', stacks: emptyStacks(), visited: ['home'] }),
}));

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
}

interface ToastState {
  toasts: Toast[];
  show: (text: string, kind?: Toast['kind']) => void;
  dismiss: (id: number) => void;
}

let toastId = 0;
export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  show(text, kind = 'info') {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, kind, text }] }));
    setTimeout(() => get().dismiss(id), 3800);
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export type Lang = 'en' | 'hi' | 'hinglish';

export interface Settings {
  lang: Lang;
  lite: boolean;
  sound: boolean;
  vibration: boolean;
  notifyWickets: boolean;
  notifyBoundaries: boolean;
  notifyPredictions: boolean;
}

const defaults: Settings = {
  lang: 'en', lite: false, sound: true, vibration: true,
  notifyWickets: true, notifyBoundaries: true, notifyPredictions: true,
};
const SKEY = 'krik.settings';

function loadSettings(): Settings {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(SKEY) ?? '{}') };
  } catch {
    return defaults;
  }
}

interface SettingsState extends Settings {
  set: (patch: Partial<Settings>) => void;
}

const applyLite = (lite: boolean) => typeof document !== 'undefined' && document.documentElement.classList.toggle('lite', lite);

export const useSettings = create<SettingsState>((set, get) => ({
  ...loadSettings(),
  set(patch) {
    set(patch);
    const { set: _s, ...rest } = get();
    try {
      localStorage.setItem(SKEY, JSON.stringify(rest));
    } catch {
      /* ignore */
    }
    if ('lite' in patch) applyLite(!!patch.lite);
  },
}));
applyLite(useSettings.getState().lite);

export const hasSeenOnboarding = () => {
  try {
    return localStorage.getItem('krik.onboarded') === '1';
  } catch {
    return false;
  }
};
export const markOnboarded = () => {
  try {
    localStorage.setItem('krik.onboarded', '1');
  } catch {
    /* ignore */
  }
};
