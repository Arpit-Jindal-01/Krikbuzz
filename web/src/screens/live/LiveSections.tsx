import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BallChip } from '../../components/ui/Cricket';
import { Card } from '../../components/ui/Surface';
import { cn } from '../../lib/cn';
import { ballLabel, chipOf, describeBall, groupOvers, totalOf, type OverGroup } from '../../lib/derive';
import type { BallMsg } from '../../lib/realtime';
import type { CommentaryI18n } from '../../store/match';
import type { Scorecard } from '@krik/shared';

export const BLUE = '#4da3ff';

export const SectionHead = ({ title, right }: { title: string; right?: React.ReactNode }) => (
  <div className="mb-2 mt-1 flex items-center justify-between">
    <h2 className="font-heading text-[15px] font-semibold tracking-tight">{title}</h2>
    {right}
  </div>
);

export function tagOf(b: BallMsg): { label: string; cls: string } | null {
  if (b.wicket) return { label: 'WICKET', cls: 'bg-wicket/20 text-wicket' };
  if (b.runsBat === 6) return { label: 'SIX', cls: 'bg-lime text-on-brand' };
  if (b.runsBat === 4) return { label: 'FOUR', cls: 'bg-[#4da3ff]/20 text-[#7cbcff]' };
  return null;
}

/** One delivery in the timeline: "5.6 | SIX", bowler to batter, then the commentary line. */
export function CommentaryItem({ b, text, fresh }: { b: BallMsg; text: string; fresh?: boolean }) {
  const tag = tagOf(b);
  return (
    <li className={cn('flex gap-3 border-b border-line/60 py-3', fresh && 'animate-fade-up', b.wicket && fresh && 'bg-wicket/5')}>
      <div className="flex w-11 shrink-0 flex-col items-center gap-1.5">
        <span className="num text-[12px] font-semibold text-muted">{ballLabel(b)}</span>
        <BallChip value={chipOf(b)} size="sm" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="mb-0.5 flex items-center gap-2">
          {tag && <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider', tag.cls)}>{tag.label}</span>}
          <span className="truncate text-[11px] text-muted">{b.bowler} to {b.batter}</span>
        </div>
        <p className="text-[14px] leading-snug">{text}</p>
      </div>
    </li>
  );
}

export const commentText = (b: BallMsg, c?: CommentaryI18n) => c?.en ?? describeBall(b);

/* Key stats: only what the stored balls support (no toss is stored, so none is shown). */
export function KeyStats({ card, groups }: { card: Scorecard; groups: OverGroup[] }) {
  const last5 = groups.slice(-5);
  const lastW = card.fallOfWickets[card.fallOfWickets.length - 1];
  const p = card.currentPartnership;
  const fours = card.batting.reduce((n, b) => n + b.fours, 0);
  const sixes = card.batting.reduce((n, b) => n + b.sixes, 0);
  const rows: [string, string, string?][] = [];
  if (p) rows.push(['Partnership', `${p.runs} (${p.balls})`, p.batters.join(' & ')]);
  if (lastW) rows.push(['Last wicket', lastW.player, `${lastW.runs}/${lastW.wicketNo} at ${lastW.overs} ov`]);
  if (last5.length) rows.push([`Last ${last5.length} over${last5.length === 1 ? '' : 's'}`, `${last5.reduce((n, o) => n + o.runs, 0)} runs`, `${last5.reduce((n, o) => n + o.wickets, 0)} wkt · ${last5.map((o) => o.runs).join(' · ')}`]);
  rows.push(['Boundaries', `${fours} four${fours === 1 ? '' : 's'} · ${sixes} six${sixes === 1 ? '' : 'es'}`]);
  if (card.extras.total) rows.push(['Extras', String(card.extras.total), `${card.extras.wides}w ${card.extras.noBalls}nb ${card.extras.byes}b ${card.extras.legByes}lb`]);
  return (
    <Card className="overflow-hidden">
      <ul>
        {rows.map(([k, v, sub]) => (
          <li key={k} className="flex items-baseline justify-between gap-3 border-t border-line px-4 py-2.5 first:border-t-0">
            <span className="text-[12px] text-muted">{k}</span>
            <span className="min-w-0 text-right"><span className="num text-[14px] font-semibold">{v}</span>{sub && <span className="block truncate text-[11px] text-muted">{sub}</span>}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* Recent over summary with previous-over navigation. */
export function OverSummary({ inn }: { inn: readonly BallMsg[] }) {
  const groups = useMemo(() => groupOvers(inn), [inn]);
  const [back, setBack] = useState(0);
  if (!groups.length) return null;
  const idx = Math.max(0, groups.length - 1 - back);
  const o = groups[idx];
  const first = o.balls[0];
  const start = `${first.score.runs - totalOf(first)}/${first.score.wkts - (first.wicket ? 1 : 0)}`;
  const legal = o.balls.filter((b) => b.legal).length;
  const batters = [...o.balls.reduce((m, b) => {
    const x = m.get(b.batter) ?? { r: 0, b: 0 };
    x.r += b.runsBat; if (b.extraType !== 'wide') x.b += 1;
    return m.set(b.batter, x);
  }, new Map<string, { r: number; b: number }>())];
  const conceded = o.balls.reduce((n, b) => n + (b.extraType === 'bye' || b.extraType === 'legbye' ? 0 : totalOf(b)), 0);
  const bowlerW = o.balls.filter((b) => b.wicket && b.wicket.kind !== 'runout').length;
  return (
    <Card className="overflow-hidden border-lime/20">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <button aria-label="Previous over" disabled={idx === 0} onClick={() => setBack((x) => Math.min(groups.length - 1, x + 1))} className="grid size-9 place-items-center rounded-full text-ink disabled:opacity-30 active:bg-white/10"><ChevronLeft size={20} /></button>
        <div className="text-center">
          <div className="font-heading text-[15px] font-semibold">Over {o.over + 1}</div>
          <div className="num text-[11px] text-muted">{start} → {o.score}{legal < 6 && idx === groups.length - 1 ? ' · in progress' : ''}</div>
        </div>
        <button aria-label="Next over" disabled={back === 0} onClick={() => setBack((x) => Math.max(0, x - 1))} className="grid size-9 place-items-center rounded-full text-ink disabled:opacity-30 active:bg-white/10"><ChevronRight size={20} /></button>
      </div>
      <div className="px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Deliveries this over">
          {o.balls.map((b) => <BallChip key={b.seq} value={chipOf(b)} />)}
          <span className="num ml-auto text-[18px] font-bold">{o.runs}<span className="ml-1 text-[11px] font-normal text-muted">runs{o.wickets ? ` · ${o.wickets} wkt` : ''}</span></span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
          <div className="rounded-xl bg-elevated px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Batters</div>
            {batters.map(([n, x]) => <div key={n} className="mt-1 flex justify-between gap-2"><span className="truncate">{n}</span><span className="num text-muted">{x.r} ({x.b})</span></div>)}
          </div>
          <div className="rounded-xl bg-elevated px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Bowler</div>
            <div className="mt-1 flex justify-between gap-2"><span className="truncate">{o.bowler}</span><span className="num text-muted">{conceded}/{bowlerW}</span></div>
            <div className="mt-1 text-[11px] text-muted">{legal} legal ball{legal === 1 ? '' : 's'}</div>
          </div>
        </div>
      </div>
    </Card>
  );
}
