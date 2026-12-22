import { useEffect, useState } from 'react';
import { cn } from '../../lib/cn';
import { TopBar } from '../../components/ui/Nav';
import { useNav } from '../../store/ui';
import { ArenaTab } from './ArenaTab';
import { LeaderboardTab } from './LeaderboardTab';

const TABS = [['arena', 'Arena'], ['board', 'Leaderboard']] as const;

export function PredictScreen() {
  const [tab, setTab] = useState<'arena' | 'board'>('arena');
  const intent = useNav((s) => s.intent);
  useEffect(() => {
    if (!intent.predictTab) return;
    setTab(intent.predictTab);
    useNav.getState().setIntent({});
  }, [intent.predictTab]);
  return (
    <>
      <TopBar title="Prediction Arena" subtitle="Call the over, climb the board" />
      <div role="tablist" aria-label="Prediction views" className="mx-4 my-3 flex shrink-0 rounded-xl border border-line bg-surface p-1">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn('h-9 flex-1 rounded-lg text-[13px] font-medium transition-colors', tab === id ? 'bg-brand text-bg' : 'text-muted hover:text-ink')}>
            {label}
          </button>
        ))}
      </div>
      <div className="scroll-y min-h-0 flex-1">{tab === 'arena' ? <ArenaTab /> : <LeaderboardTab />}</div>
    </>
  );
}
