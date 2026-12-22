import { useLive } from '../store/live';
import { useMatch } from '../store/match';
import { useNav, type SubScreen, type Tab } from '../store/ui';
import type { BallMsg } from './realtime';

/** Live Match Centre views that show the score (or every ball as it happens). */
const LIVE_SCORE_VIEWS = ['live', 'scorecard', 'overs', 'commentary'];
const SETTLE_MS = 700;

export interface SeenMark { seq: number; cycle: number }

/** Is the match score on screen for this navigation state? Predict and Ask always carry the mini-player. */
export function scoreVisible(n: { tab: Tab; stacks: Record<Tab, SubScreen[]>; liveSub: string }): boolean {
  if (n.tab === 'predict' || n.tab === 'ask') return true;
  if (n.stacks[n.tab].length) return false;
  return n.tab !== 'live' || LIVE_SCORE_VIEWS.includes(n.liveSub);
}

/** Balls bowled since the last one seen. After a new match starts, only that match's balls count. */
export function missedSince(seen: SeenMark | null, balls: readonly BallMsg[]): { missed: BallMsg[]; newMatch: boolean } {
  const last = balls[balls.length - 1];
  if (!seen || !last || last.seq <= seen.seq) return { missed: [], newMatch: false };
  return { missed: balls.filter((b) => b.seq > seen.seq), newMatch: last.cycle > seen.cycle };
}

const keyOf = (matchId: string) => `krik.seen.${matchId}`;
const memory = new Map<string, SeenMark>();

export function loadSeen(matchId: string): SeenMark | null {
  const held = memory.get(matchId);
  if (held) return held;
  try {
    const v = JSON.parse(localStorage.getItem(keyOf(matchId)) ?? 'null');
    return typeof v?.seq === 'number' && typeof v?.cycle === 'number' ? v : null;
  } catch {
    return null;
  }
}

function saveSeen(matchId: string, mark: SeenMark) {
  const held = memory.get(matchId);
  if (held?.seq === mark.seq && held.cycle === mark.cycle) return;
  memory.set(matchId, mark);
  try {
    localStorage.setItem(keyOf(matchId), JSON.stringify(mark));
  } catch {
    /* storage blocked: still works until the app is closed */
  }
}

/** Test aid: forget the in-memory copy, as closing the app does. */
export const forgetSeen = () => memory.clear();

/**
 * Remembers the last ball the user actually had on screen (saved on the device, so it survives closing
 * the app). When the score comes back into view with fresh data, whatever was bowled since is the recap.
 * Runs on store subscriptions, not React effects, so going to the background is recorded immediately.
 */
export function startAwayTracker(): () => void {
  let away = true;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const settle = () => {
    timer = undefined;
    const { matchId, balls, setRecap } = useMatch.getState();
    const { missed, newMatch } = missedSince(loadSeen(matchId), balls);
    if (missed.length) setRecap(missed, newMatch);
    away = false;
    check();
  };

  const check = () => {
    const m = useMatch.getState();
    const last = m.balls[m.balls.length - 1];
    const watching = !document.hidden && scoreVisible(useNav.getState()) && useLive.getState().synced && !m.loading && !m.staleSince;
    if (!watching || !last) {
      away = true;
      clearTimeout(timer);
      timer = undefined;
    } else if (away) {
      timer ??= setTimeout(settle, SETTLE_MS); // lets balls queued while suspended land first
    } else {
      saveSeen(m.matchId, { seq: last.seq, cycle: last.cycle });
    }
  };

  const offs = [useMatch.subscribe(check), useLive.subscribe(check), useNav.subscribe(check)];
  document.addEventListener('visibilitychange', check);
  check();
  return () => {
    clearTimeout(timer);
    offs.forEach((f) => f());
    document.removeEventListener('visibilitychange', check);
  };
}
