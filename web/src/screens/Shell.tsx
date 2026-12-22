import { useEffect, type ReactNode } from 'react';
import { ConnectionBanner, ToastHost } from '../components/ui/Feedback';
import { TabBar } from '../components/ui/Nav';
import { Announcer } from '../components/Announcer';
import { Celebrations } from '../components/Celebrations';
import { GuestScreen, SignInPrompt } from '../components/GuestGate';
import { useAuth } from '../store/auth';
import { AwayRecap } from '../components/match/AwayRecap';
import { MiniPlayer } from '../components/match/MiniPlayer';
import { startAwayTracker } from '../lib/away';
import { useMatchFeed } from '../lib/matchFeed';
import { useMatch } from '../store/match';
import { LiveScreen } from './live/LiveScreen';
import { useLive } from '../store/live';
import { useNav, type SubScreen, type Tab } from '../store/ui';
import { FansScreen } from './fans/FansScreen';
import { AskScreen } from './ask/AskScreen';
import { HomeScreen } from './home/HomeScreen';
import { NotificationsScreen } from './me/NotificationsScreen';
import { ProfileScreen } from './me/ProfileScreen';
import { SettingsScreen } from './me/SettingsScreen';
import { RealMatchScreen } from './real/RealMatchScreen';
import { ScheduleScreen } from './schedule/ScheduleScreen';
import { PredictScreen } from './predict/PredictScreen';
import { PlayerScreen } from './players/PlayerScreen';
import { SearchScreen } from './players/SearchScreen';

const SUBS: Partial<Record<SubScreen, () => ReactNode>> = { profile: ProfileScreen, notifications: NotificationsScreen, settings: SettingsScreen, realMatch: RealMatchScreen, player: PlayerScreen, search: SearchScreen, schedule: ScheduleScreen };

const ROOTS: Record<Tab, () => ReactNode> = {
  home: HomeScreen,
  live: LiveScreen,
  predict: PredictScreen,
  fans: FansScreen,
  ask: AskScreen,
};

export function Shell() {
  const matchId = useMatch((m) => m.matchId);
  const attempt = useMatch((m) => m.attempt);
  useMatchFeed(matchId, attempt);
  useEffect(() => startAwayTracker(), []);
  const { tab, visited, stacks, pop } = useNav();
  const guest = useAuth((a) => a.status === 'guest');
  const status = useLive((s) => s.status);
  const recovered = useLive((s) => s.justRecovered);
  const bannerOn = status === 'reconnecting' || status === 'offline' || recovered;

  // Browser/Android back button pops sub-screens instead of leaving the app.
  const depth = stacks[tab].length;
  useEffect(() => {
    if (depth === 0) return;
    history.pushState({ sub: depth }, '');
    const onPop = () => pop();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [depth, pop]);

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col" style={bannerOn ? ({ '--safe-top': '0px' } as React.CSSProperties) : undefined}>
        <div style={{ paddingTop: bannerOn ? 'var(--frame-safe-top, env(safe-area-inset-top, 0px))' : 0 }}>
          <ConnectionBanner />
        </div>
        {visited.map((id) => {
          const Root = ROOTS[id];
          const top = stacks[id][stacks[id].length - 1];
          const Sub = top ? (guest && (top === 'profile' || top === 'notifications') ? () => <GuestScreen title={top === 'profile' ? 'Profile' : 'Notifications'} /> : SUBS[top]) : undefined;
          return (
            <section key={id} hidden={id !== tab} aria-label={id} className="flex min-h-0 flex-1 animate-fade-in flex-col">
              <div hidden={!!Sub} className="flex min-h-0 flex-1 flex-col"><Root /></div>
              {Sub && <div key={top} className="flex min-h-0 flex-1 animate-fade-in flex-col"><Sub /></div>}
            </section>
          );
        })}
      </div>
      <AwayRecap place="dock" className="shrink-0 border-t border-line bg-surface px-4 py-3" />
      <MiniPlayer />
      <TabBar />
      <Announcer />
      <Celebrations />
      <ToastHost />
      <SignInPrompt />
    </>
  );
}
