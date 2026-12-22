import { Check, ChevronRight, Target } from 'lucide-react';
import { cn } from '../../lib/cn';
import { useNow } from '../../lib/hooks';
import { useFx } from '../../store/fx';
import { useFxAllowed } from '../../lib/fxScope';
import { useLive } from '../../store/live';
import { useMatch } from '../../store/match';
import { sameOver, usePredict } from '../../store/predict';
import { useNav } from '../../store/ui';
import { TeamCrest } from '../ui/Cricket';

/**
 * Persistent match strip above the tab bar on Predict, Fans and Ask: the score never leaves the screen,
 * one tap returns to the live centre, and the pill shows the one thing worth doing next (call the over).
 */
export function MiniPlayer() {
  const tab = useNav((s) => s.tab);
  const go = useNav((s) => s.go);
  const allowed = useFxAllowed();
  const fxKind = useFx((f) => (allowed ? f.current?.kind : undefined));
  const fxId = useFx((f) => (allowed ? f.current?.id ?? 0 : 0));
  const { meta, balls } = useMatch();
  const { open, mine, skew } = usePredict();
  const viewers = useLive((s) => s.viewers);
  const now = useNow(500);
  if (!meta || !balls.length || !['predict', 'fans', 'ask'].includes(tab)) return null;

  const last = balls[balls.length - 1];
  const bat = last.innings === 1 ? meta.battingFirst : meta.teams.a.id === meta.battingFirst ? meta.teams.b.id : meta.teams.a.id;
  const team = meta.teams.a.id === bat ? meta.teams.a : meta.teams.b;
  const inPlay = !last.score.complete ? { cycle: last.cycle, innings: last.innings, over: last.over } : null;
  const openNow = open && !sameOver(open, inPlay) ? open : null;
  const mineOpen = openNow ? mine.find((p) => sameOver(p, openNow)) : undefined;
  const secs = openNow ? Math.max(0, Math.ceil((openNow.closesAt! - (now + skew)) / 1000)) : 0;

  let pill: React.ReactNode;
  if (openNow && mineOpen) pill = <span className="flex items-center gap-1 text-success"><Check size={13} /> Picked {mineOpen.bucket}</span>;
  else if (openNow && secs > 0) pill = <span className="flex items-center gap-1 font-semibold text-brand"><Target size={13} /> Over {openNow.over + 1} · {secs}s</span>;
  else pill = <span className="flex items-center gap-1.5 text-wicket"><span className="size-1.5 animate-pulse-live rounded-full bg-wicket" /> PRACTICE{viewers > 0 ? ` · ${viewers}` : ''}</span>;

  return (
    <div className="px-3 pb-2">
      <div key={fxId} className={cn('flex items-center gap-2 rounded-2xl border border-line bg-surface px-3 py-2 shadow-[0_8px_22px_-14px_rgb(40_20_120/0.5)]', fxKind && `bloom-${fxKind}`)}>
        <button onClick={() => go('live')} aria-label="Open the live match" className="flex min-w-0 flex-1 items-center gap-2.5 text-left active:opacity-70">
          <TeamCrest short={team.short} color={team.color} size={26} />
          <span className="num text-[17px] font-bold leading-none">{last.score.runs}/{last.score.wkts}</span>
          <span className="num text-xs text-muted">{last.score.overs} ov</span>
          {last.score.target != null && !last.score.complete && <span className="truncate text-[11px] text-muted">need {last.score.runsNeeded}</span>}
          <ChevronRight size={14} className="ml-auto shrink-0 text-muted" />
        </button>
        <button onClick={() => go(openNow && !mineOpen ? 'predict' : 'live')} className="shrink-0 rounded-full bg-bg px-2.5 py-1.5 text-[11px] font-bold tracking-wide">
          {pill}
        </button>
      </div>
    </div>
  );
}

/** Row of next steps shown at the end of a screen, so no screen is a dead end. */
export function NextSteps({ items }: { items: { icon: React.ReactNode; label: string; hint?: string; onClick: () => void }[] }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((it) => (
        <button key={it.label} onClick={it.onClick} className="flex flex-col items-start gap-1 rounded-2xl border border-line bg-surface p-3 text-left shadow-[0_6px_18px_-14px_rgb(40_20_120/0.4)] transition-transform active:scale-[0.97]">
          <span className="grid size-8 place-items-center rounded-full bg-brand/10 text-brand">{it.icon}</span>
          <span className="text-[13px] font-semibold leading-tight">{it.label}</span>
          {it.hint && <span className="text-[11px] leading-tight text-muted">{it.hint}</span>}
        </button>
      ))}
    </div>
  );
}
