import { useState } from 'react';
import { RecapCard } from '../../components/match/Parts';
import { TeamCrest } from '../../components/ui/Cricket';
import { ErrorState, LiveDot } from '../../components/ui/Feedback';
import { cn } from '../../lib/cn';
import { useLive } from '../../store/live';
import { useMatch } from '../../store/match';
import { CommentaryTab } from './CommentaryTab';
import { InfoTab } from './InfoTab';
import { LiveTab } from './LiveTab';
import { ScorecardTab } from './ScorecardTab';

type Sub = 'info' | 'live' | 'scorecard' | 'commentary';
const SUBS: [Sub, string][] = [['info', 'Info'], ['live', 'Live'], ['scorecard', 'Scorecard'], ['commentary', 'Commentary']];

export function LiveScreen() {
  const [sub, setSub] = useState<Sub>('live');
  const [seen, setSeen] = useState<Sub[]>(['live']);
  const { meta, error, retry, recap, dismissRecap } = useMatch();
  const viewers = useLive((s) => s.viewers);
  const go = (s: Sub) => {
    setSub(s);
    setSeen((v) => (v.includes(s) ? v : [...v, s]));
  };

  return (
    <>
      <header className="shrink-0 px-4 pb-3" style={{ paddingTop: 'calc(var(--safe-top) + 12px)' }}>
        <div className="flex items-center justify-between">
          {meta ? (
            <div className="flex min-w-0 items-center gap-2.5">
              <TeamCrest short={meta.teams.a.short} color={meta.teams.a.color} size={30} />
              <h1 className="truncate font-heading text-[17px] font-semibold">{meta.teams.a.short} <span className="text-muted">vs</span> {meta.teams.b.short}</h1>
              <TeamCrest short={meta.teams.b.short} color={meta.teams.b.color} size={30} />
            </div>
          ) : (
            <h1 className="font-heading text-[17px] font-semibold">Live</h1>
          )}
          {meta?.status === 'live' && (
            <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-lime px-2.5 py-1 text-[11px] font-bold tracking-wider text-bg">
              <LiveDot className="bg-bg" /> LIVE{viewers > 0 && <span className="font-medium opacity-70">· {viewers}</span>}
            </span>
          )}
        </div>
        {meta && <p className="mt-1 truncate text-xs text-muted">{meta.title} · {meta.venue}</p>}
      </header>

      <div role="tablist" aria-label="Match views" className="mx-4 mb-3 flex shrink-0 rounded-xl border border-line bg-surface p-1">
        {SUBS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={sub === id} onClick={() => go(id)} className={cn('h-9 flex-1 rounded-lg text-[13px] max-[380px]:text-[12px] font-medium transition-colors', sub === id ? 'bg-lime text-bg' : 'text-muted hover:text-ink')}>
            {label}
          </button>
        ))}
      </div>

      {recap && <RecapCard recap={recap} onClose={dismissRecap} />}

      {error && !meta ? (
        <ErrorState message={error} onRetry={retry} />
      ) : (
        SUBS.filter(([id]) => seen.includes(id)).map(([id]) => (
          <div key={id} role="tabpanel" hidden={sub !== id} className={cn('min-h-0 flex-1 flex-col', sub === id ? 'flex' : 'hidden')}>
            {id === 'commentary' ? (
              <CommentaryTab />
            ) : (
              <div className="scroll-y min-h-0 flex-1">{id === 'info' ? <InfoTab /> : id === 'live' ? <LiveTab /> : <ScorecardTab />}</div>
            )}
          </div>
        ))
      )}
    </>
  );
}
