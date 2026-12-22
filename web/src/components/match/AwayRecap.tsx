import { battingTeamOf } from '../../lib/derive';
import { scoreVisible } from '../../lib/away';
import { useMatch } from '../../store/match';
import { useNav } from '../../store/ui';
import { RecapCard } from './Parts';

const MAX_AGE_MS = 5 * 60_000;

/** Shows the recap where the score is: inline in the Live view, docked above the tab bar everywhere else. */
export function AwayRecap({ place, className }: { place: 'live' | 'dock'; className?: string }) {
  const here = useNav((n) => {
    const inLiveView = n.tab === 'live' && !n.stacks.live.length && n.liveSub === 'live';
    return place === 'live' ? inLiveView : !inLiveView && scoreVisible(n);
  });
  const { recap, recapAt, dismissRecap, balls, meta } = useMatch();
  if (!here || !recap || Date.now() - recapAt > MAX_AGE_MS) return null;
  const last = balls[balls.length - 1];
  const now = meta && last ? `${battingTeamOf(meta, last.innings).short} ${last.score.runs}/${last.score.wkts} (${last.score.overs})` : null;
  const view = () => {
    const nav = useNav.getState();
    nav.setIntent({ liveSub: 'commentary' });
    nav.go('live');
  };
  return <div className={className}><RecapCard recap={recap} now={now} onClose={dismissRecap} onView={view} /></div>;
}
