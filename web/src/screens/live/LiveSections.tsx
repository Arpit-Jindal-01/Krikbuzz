import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { BallChip } from '../../components/ui/Cricket';
import { PlayerAvatar } from '../../components/ui/Player';
import { openPlayerByName } from '../../lib/playerNav';
import { cn } from '../../lib/cn';
import { ballLabel, chipOf, describeBall, groupOvers, totalOf, type OverGroup } from '../../lib/derive';
import type { BallMsg } from '../../lib/realtime';
import type { CommentaryI18n } from '../../store/match';
import type { Scorecard } from '@krik/shared';
import type { LiveView } from '../../lib/derive';

export const BLUE = '#4da3ff';

export const SectionHead = ({ title, right }: { title: string; right?: React.ReactNode }) => (
  <div className="mb-1 mt-7 flex items-center justify-between border-t border-line pt-4">
    <h2 className="font-heading text-[12.5px] font-bold uppercase tracking-[0.14em]">{title}</h2>
    {right}
  </div>
);

export function tagOf(b: BallMsg): { label: string; cls: string } | null {
  if (b.wicket) return { label: 'WICKET', cls: 'bg-wicket/20 text-wicket' };
  if (b.runsBat === 6) return { label: 'SIX', cls: 'bg-lime text-on-brand' };
  if (b.runsBat === 4) return { label: 'FOUR', cls: 'bg-[#4da3ff]/20 text-[#7cbcff]' };
  return null;
}

/** One delivery: "13.4", bowler to batter, bold outcome, then the commentary line. */
export function CommentaryItem({ b, text, fresh }: { b: BallMsg; text: string; fresh?: boolean }) {
  const tag = tagOf(b);
  const total = totalOf(b);
  const outcome = b.wicket ? 'WICKET' : b.runsBat === 6 ? 'SIX' : b.runsBat === 4 ? 'FOUR' : b.extraType === 'wide' ? 'WIDE' : b.extraType === 'noball' ? 'NO BALL' : total === 0 ? 'no run' : `${total} run${total === 1 ? '' : 's'}`;
  return (
    <li className={cn('flex gap-3 border-b border-line/60 py-3.5 last:border-b-0', fresh && 'animate-fade-up', b.wicket && fresh && 'bg-wicket/5')}>
      <div className="flex w-11 shrink-0 flex-col items-center gap-1.5">
        <span className="num text-[13px] font-bold">{ballLabel(b)}</span>
        <BallChip value={chipOf(b)} size="sm" />
      </div>
      <div className="min-w-0 flex-1">
        {b.wicket && <div className="mb-1 flex items-center gap-1.5 text-[12px] text-muted"><PlayerAvatar name={b.wicket.playerOut ?? b.batter} size="xs" />{b.wicket.playerOut ?? b.batter} is out</div>}
        <p className="text-[14px] leading-snug">
          {tag && <b className={cn('mr-1.5 text-[12px] tracking-wider', b.wicket ? 'text-wicket' : b.runsBat === 6 ? 'text-lime' : 'text-[#7cbcff]')}>{outcome}</b>}
          {text}
        </p>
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
    <ul>
      {rows.map(([k, v, sub]) => (
        <li key={k} className="flex items-baseline justify-between gap-3 border-b border-line/60 py-2.5 last:border-b-0">
          <span className="text-[13px] font-bold">{k}</span>
          <span className="min-w-0 text-right"><span className="num text-[13.5px]">{v}</span>{sub && <span className="block truncate text-[11.5px] text-muted">{sub}</span>}</span>
        </li>
      ))}
    </ul>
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
    <div>
      <div className="flex items-center justify-between border-b border-line/60 pb-2">
        <button aria-label="Previous over" disabled={idx === 0} onClick={() => setBack((x) => Math.min(groups.length - 1, x + 1))} className="grid size-9 place-items-center rounded-full text-ink disabled:opacity-30 active:bg-white/10"><ChevronLeft size={20} /></button>
        <div className="text-center">
          <div className="font-heading text-[15px] font-semibold">Over {o.over + 1}</div>
          <div className="num text-[11px] text-muted">{start} → {o.score}{legal < 6 && idx === groups.length - 1 ? ' · in progress' : ''}</div>
        </div>
        <button aria-label="Next over" disabled={back === 0} onClick={() => setBack((x) => Math.max(0, x - 1))} className="grid size-9 place-items-center rounded-full text-ink disabled:opacity-30 active:bg-white/10"><ChevronRight size={20} /></button>
      </div>
      <div className="py-3">
        <div className="flex flex-wrap items-center gap-1.5" aria-label="Deliveries this over">
          {o.balls.map((b) => <BallChip key={b.seq} value={chipOf(b)} />)}
          <span className="num ml-auto text-[18px] font-bold">{o.runs}<span className="ml-1 text-[11px] font-normal text-muted">runs{o.wickets ? ` · ${o.wickets} wkt` : ''}</span></span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-5 text-[12px]">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Batters</div>
            {batters.map(([n, x]) => <div key={n} className="mt-1 flex justify-between gap-2"><span className="truncate">{n}</span><span className="num text-muted">{x.r} ({x.b})</span></div>)}
          </div>
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">Bowler</div>
            <div className="mt-1 flex justify-between gap-2"><span className="truncate">{o.bowler}</span><span className="num text-muted">{conceded}/{bowlerW}</span></div>
            <div className="mt-1 text-[11px] text-muted">{legal} legal ball{legal === 1 ? '' : 's'}</div>
          </div>
        </div>
      </div>
    </div>
  );
}


/* Batting and bowling: table-like rows, no per-player cards */
const th = 'py-2 text-[10px] font-semibold uppercase tracking-wider text-muted';
export function LiveTables({ batters, bowler }: { batters: LiveView['batters']; bowler: LiveView['bowler'] }) {
  return (
    <div className="space-y-5">
      <table className="w-full table-fixed text-[13.5px]">
        <thead><tr className="border-b border-line">
          <th className={cn(th, 'text-left')}>Batter</th>
          {['R', 'B', '4s', '6s', 'SR'].map((h) => <th key={h} className={cn(th, 'text-right', h === 'SR' ? 'w-[46px]' : 'w-[34px]')}>{h}</th>)}
        </tr></thead>
        <tbody>
          {batters.length === 0 && <tr><td colSpan={6} className="py-3 text-muted">Next batter walking in…</td></tr>}
          {batters.map((b) => (
            <tr key={b.name} className="border-b border-line/60">
              <td className="py-2.5 pr-2 font-semibold"><button onClick={() => void openPlayerByName(b.name)} className="flex max-w-full items-center gap-2 text-left active:opacity-60"><PlayerAvatar name={b.name} size="xs" /><span className="truncate">{b.name}{b.onStrike && <span aria-label="on strike" className="ml-1 text-lime">*</span>}</span></button></td>
              <td className="num text-right font-bold">{b.runs}</td>
              <td className="num text-right text-muted">{b.balls}</td>
              <td className="num text-right text-muted">{b.fours}</td>
              <td className="num text-right text-muted">{b.sixes}</td>
              <td className="num text-right text-muted">{b.strikeRate.toFixed(0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {bowler && (
        <table className="w-full table-fixed text-[13.5px]">
          <thead><tr className="border-b border-line">
            <th className={cn(th, 'text-left')}>Bowler</th>
            {['O', 'M', 'R', 'W', 'ECO'].map((h) => <th key={h} className={cn(th, 'text-right', h === 'ECO' ? 'w-[46px]' : 'w-[34px]')}>{h}</th>)}
          </tr></thead>
          <tbody><tr className="border-b border-line/60">
            <td className="py-2.5 pr-2 font-semibold"><button onClick={() => void openPlayerByName(bowler.name)} className="flex max-w-full items-center gap-2 text-left active:opacity-60"><PlayerAvatar name={bowler.name} size="xs" className="rounded-full ring-2 ring-lime/70" /><span className="truncate" title="Current bowler">{bowler.name}</span></button></td>
            <td className="num text-right">{bowler.overs}</td>
            <td className="num text-right text-muted">{bowler.maidens}</td>
            <td className="num text-right text-muted">{bowler.runs}</td>
            <td className="num text-right font-bold">{bowler.wickets}</td>
            <td className="num text-right text-muted">{bowler.economy.toFixed(1)}</td>
          </tr></tbody>
        </table>
      )}
    </div>
  );
}

/* Win probability: a transparent estimate from the score, run rate and wickets in hand (no betting-market or ML feed). */
export function winProbability(s: { runs: number; wkts: number; rr: number; legalBalls: number; target?: number | null; runsNeeded?: number | null; ballsLeft?: number | null }, maxOvers: number, maxWkts: number): number {
  const sig = (x: number) => 1 / (1 + Math.exp(-x));
  const inHand = Math.max(0, maxWkts - s.wkts) / maxWkts;
  const rate = Math.max(s.rr, 4) / 6; // runs per ball
  const factor = 0.55 + 0.45 * inHand;
  let p: number;
  if (s.target != null && s.ballsLeft != null) {
    const proj = s.runs + s.ballsLeft * rate * factor;
    p = sig((proj - s.target) / Math.max(8, s.target * 0.12));
  } else {
    const left = Math.max(0, maxOvers * 6 - s.legalBalls);
    const proj = s.runs + left * rate * factor;
    const par = maxOvers * 8;
    p = sig((proj - par) / (par * 0.14));
  }
  return Math.min(97, Math.max(3, Math.round(p * 100)));
}

export function WinProbability({ a, b, pa }: { a: string; b: string; pa: number }) {
  return (
    <div aria-label={`Win probability estimate: ${a} ${pa} percent, ${b} ${100 - pa} percent`}>
      <div className="mb-1.5 flex items-baseline justify-between text-[13px] font-bold"><span>{a} <span className="num text-lime">{pa}%</span></span><span className="text-[10px] font-semibold uppercase tracking-wider text-muted">Win probability · estimate</span><span><span className="num text-gold">{100 - pa}%</span> {b}</span></div>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-lime transition-[width] duration-700" style={{ width: `${pa}%` }} /><div className="h-full flex-1 bg-gold/70" /></div>
    </div>
  );
}
