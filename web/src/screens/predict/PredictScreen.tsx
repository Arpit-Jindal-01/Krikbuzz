import { History } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '../../lib/cn';
import { useCountUp } from '../../lib/hooks';
import { useMatch } from '../../store/match';
import { usePredict } from '../../store/predict';
import { useNav } from '../../store/ui';
import { ArenaTab } from './ArenaTab';
import { HistoryTab } from './HistoryTab';
import { LeaderboardTab } from './LeaderboardTab';

type Tab = 'arena' | 'board' | 'history';
const TABS: [Tab, string][] = [['arena', 'Arena'], ['board', 'Leaderboard'], ['history', 'History']];

export function PredictScreen() {
  const [tab, setTab] = useState<Tab>('arena');
  const intent = useNav((s) => s.intent);
  const meta = useMatch((s) => s.meta);
  const totals = usePredict((s) => s.totals);
  const points = useCountUp(totals?.points ?? 0);
  useEffect(() => {
    if (!intent.predictTab) return;
    setTab(intent.predictTab);
    useNav.getState().setIntent({});
  }, [intent.predictTab]);
  return (
    <>
      <header className="shrink-0 border-b border-line bg-surface px-4 pb-3" style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-heading text-[22px] font-bold leading-tight">Prediction Arena</h1>
            <p className="text-[12.5px] text-muted">Predict. Compete. Win.</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="rounded-xl bg-lime/10 px-3 py-1.5 text-right">
              <div className="num text-[17px] font-bold leading-none text-lime">{points}</div>
              <div className="mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted">points</div>
            </div>
            <button onClick={() => setTab('history')} aria-label="Prediction history" className="grid size-11 place-items-center rounded-xl border border-line text-ink active:scale-95 active:bg-white/10"><History size={19} /></button>
          </div>
        </div>
        {meta && <p className="mt-1.5 truncate text-[11.5px] text-muted">{meta.teams.a.short} vs {meta.teams.b.short} · {meta.title}</p>}
      </header>
      <div role="tablist" aria-label="Prediction views" className="mx-4 my-3 flex shrink-0 rounded-xl border border-line bg-surface p-1">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={cn('h-9 flex-1 rounded-lg text-[13px] font-semibold transition-colors', tab === id ? 'bg-lime text-on-brand' : 'text-muted hover:text-ink')}>
            {label}
          </button>
        ))}
      </div>
      <div className="scroll-y min-h-0 flex-1">{tab === 'arena' ? <ArenaTab /> : tab === 'board' ? <LeaderboardTab /> : <HistoryTab />}</div>
    </>
  );
}
