import { useEffect, useState } from 'react';
import { RecapCard } from '../../components/match/Parts';
import { TeamCrest } from '../../components/ui/Cricket';
import { ErrorState } from '../../components/ui/Feedback';
import { cn } from '../../lib/cn';
import { useLive } from '../../store/live';
import { useMatch } from '../../store/match';
import { useNav } from '../../store/ui';
import { CommentaryTab } from './CommentaryTab';
import { InfoTab } from './InfoTab';
import { LiveTab } from './LiveTab';
import { OversTab } from './OversTab';
import { ScorecardTab } from './ScorecardTab';
import { SquadsTab } from './SquadsTab';

type Sub = 'info' | 'live' | 'scorecard' | 'squads' | 'overs' | 'commentary';
const SUBS: [Sub, string][] = [['info', 'Info'], ['live', 'Live'], ['scorecard', 'Scorecard'], ['squads', 'Squads'], ['overs', 'Overs'], ['commentary', 'Commentary']];

export function LiveScreen() {
  const [sub, setSub] = useState<Sub>('live');
  const [seen, setSeen] = useState<Sub[]>(['live']);
  const { meta, error, retry, recap, dismissRecap } = useMatch();
  const viewers = useLive((s) => s.viewers);
  const intent = useNav((s) => s.intent);
  useEffect(() => {
    if (!intent.liveSub) return;
    setSub(intent.liveSub);
    setSeen((v) => (v.includes(intent.liveSub as Sub) ? v : [...v, intent.liveSub as Sub]));
    useNav.getState().setIntent({});
  }, [intent.liveSub]);
  const go = (s: Sub) => {
    setSub(s);
    setSeen((v) => (v.includes(s) ? v : [...v, s]));
  };

  return (
    <>
      <div className="mb-3 shrink-0 border-b border-line bg-surface text-ink">
        <header className="px-4 pb-2" style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}>
          <div className="flex items-center justify-between gap-2">
            {meta ? (
              <div className="flex min-w-0 items-center gap-2.5">
                <TeamCrest short={meta.teams.a.short} color={meta.teams.a.color} size={26} />
                <h1 className="truncate font-heading text-[18px] font-semibold">{meta.teams.a.name} <span className="font-normal text-muted">vs</span> {meta.teams.b.name}</h1>
              </div>
            ) : (
              <h1 className="font-heading text-[18px] font-semibold">Live</h1>
            )}
            {meta?.status === 'live' && (
              <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-wicket/15 px-2.5 py-1 text-[10px] font-bold tracking-wider text-wicket">
                <span className="size-1.5 animate-pulse-live rounded-full bg-[#ff6b7a]" /> PRACTICE{viewers > 0 && <span className="font-medium opacity-80">· {viewers}</span>}
              </span>
            )}
          </div>
          {meta && <p className="mt-1 truncate text-xs text-muted">{meta.title} · {meta.venue}</p>}
        </header>

        <div role="tablist" aria-label="Match views" className="no-scrollbar flex overflow-x-auto px-2">
          {SUBS.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={sub === id} onClick={() => go(id)} className={cn('relative h-12 min-w-[84px] flex-1 whitespace-nowrap px-3 text-[14px] font-semibold transition-colors max-[380px]:text-[12px]', sub === id ? 'text-ink' : 'text-muted hover:text-ink')}>
              {label}
              {sub === id && <span className="absolute inset-x-0 bottom-0 h-[3px] bg-lime" />}
            </button>
          ))}
        </div>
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
              <div className="scroll-y min-h-0 flex-1">{id === 'info' ? <InfoTab /> : id === 'live' ? <LiveTab /> : id === 'squads' ? <SquadsTab /> : id === 'overs' ? <OversTab /> : <ScorecardTab />}</div>
            )}
          </div>
        ))
      )}
    </>
  );
}
