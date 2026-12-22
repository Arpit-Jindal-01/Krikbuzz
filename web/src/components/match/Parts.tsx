import { PlayerPhoto } from '../ui/Player';
import { Radio, X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { chipOf, type LiveView, type Recap } from '../../lib/derive';
import type { BallMsg } from '../../lib/realtime';
import { BallChip } from '../ui/Cricket';
import { Card } from '../ui/Surface';

export function Stat({ label, value, tone, dark }: { label: string; value: ReactNode; tone?: 'brand' | 'gold'; dark?: boolean }) {
  return (
    <div className={cn('flex-1 rounded-xl border px-3 py-2 text-center', dark ? 'border-white/10 bg-white/10' : 'border-line bg-elevated')}>
      <div className={cn('text-[10px] font-semibold uppercase tracking-[0.12em]', dark ? 'text-white/60' : 'text-muted')}>{label}</div>
      <div className={cn('num mt-0.5 text-base font-bold', tone === 'brand' && 'text-brand', tone === 'gold' && (dark ? 'text-[#ffd479]' : 'text-gold'))}>{value}</div>
    </div>
  );
}

export function BallRow({ balls, newestSeq, label }: { balls: readonly BallMsg[]; newestSeq: number | null; label?: string }) {
  return (
    <div>
      {label && <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</div>}
      <div className="flex gap-2" role="list" aria-label="Recent balls">
        {balls.length === 0 && <span className="text-sm text-muted">No balls yet</span>}
        {balls.map((b) => (
          <span key={b.seq} role="listitem" className={b.seq === newestSeq ? 'animate-pop' : undefined}>
            <BallChip value={chipOf(b)} highlight={b === balls[balls.length - 1]} />
          </span>
        ))}
      </div>
    </div>
  );
}

const th = 'py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted';

export function BattersCard({ batters }: { batters: LiveView['batters'] }) {
  return (
    <Card className="p-4">
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr>
            <th className={cn(th, 'text-left')}>Batter</th>
            {['R', 'B', '4s', '6s', 'SR'].map((h) => <th key={h} className={cn(th, 'text-right', h === 'SR' ? 'w-[46px]' : 'w-[34px]')}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {batters.length === 0 && (
            <tr><td colSpan={6} className="py-3 text-muted">Next batter walking in…</td></tr>
          )}
          {batters.map((b) => (
            <tr key={b.name} className="border-t border-line/60">
              <td className="py-2 pr-2 font-medium">
                <span className="flex items-center gap-2">
                  <PlayerPhoto name={b.name} size={28} />
                  <span className="truncate">{b.name}{b.onStrike && <span aria-label="on strike" className="ml-1 text-brand">●</span>}</span>
                </span>
              </td>
              <td className="num py-2 text-right font-bold">{b.runs}</td>
              <td className="num py-2 text-right text-muted">{b.balls}</td>
              <td className="num py-2 text-right text-muted">{b.fours}</td>
              <td className="num py-2 text-right text-muted">{b.sixes}</td>
              <td className="num py-2 text-right text-muted">{b.strikeRate.toFixed(0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

export function BowlerCard({ bowler }: { bowler: LiveView['bowler'] }) {
  if (!bowler) return null;
  return (
    <Card className="p-4">
      <table className="w-full table-fixed text-sm">
        <thead>
          <tr>
            <th className={cn(th, 'text-left')}>Bowler</th>
            {['O', 'M', 'R', 'W', 'Econ'].map((h) => <th key={h} className={cn(th, 'text-right', h === 'Econ' ? 'w-[46px]' : 'w-[34px]')}>{h}</th>)}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-line/60">
            <td className="py-2 pr-2 font-medium"><span className="flex items-center gap-2"><PlayerPhoto name={bowler.name} size={28} /><span className="truncate">{bowler.name}</span></span></td>
            <td className="num py-2 text-right">{bowler.overs}</td>
            <td className="num py-2 text-right text-muted">{bowler.maidens}</td>
            <td className="num py-2 text-right text-muted">{bowler.runs}</td>
            <td className="num py-2 text-right font-bold">{bowler.wickets}</td>
            <td className="num py-2 text-right text-muted">{bowler.economy.toFixed(1)}</td>
          </tr>
        </tbody>
      </table>
    </Card>
  );
}

/** Every number here is computed from ball data; the sentence is the latest commentary line. */
export function InsightCard({ line, source, facts }: { line: string | null; source?: 'ai' | 'template' | null; facts: string[] }) {
  return (
    <Card tone="brand" className="p-4">
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">
        <Radio size={13} /> Latest ball
      </div>
      <p className="text-[15px] leading-snug">{line ?? 'Waiting for the next ball…'}</p>
      {facts.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {facts.map((f) => (
            <li key={f} className="rounded-full border border-brand/30 bg-bg/40 px-2.5 py-1 text-[12px] text-muted">{f}</li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "While you were away": what changed, only the non-zero parts, auto-dismisses, one tap to the commentary. */
export function RecapCard({ recap, now, onClose, onView }: { recap: Recap; now?: string | null; onClose: () => void; onView?: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 20_000);
    return () => clearTimeout(t);
  }, [recap, onClose]);
  const bits = [
    recap.wickets ? plural(recap.wickets, 'wicket') : '',
    recap.sixes ? plural(recap.sixes, 'six', 'sixes') : '',
    recap.fours ? plural(recap.fours, 'four') : '',
  ].filter(Boolean);
  return (
    <div role="status" aria-live="polite" className="animate-fade-up border-l-2 border-lime pl-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.14em] text-lime">While you were away</div>
          <p className="mt-1 text-[15px] font-semibold leading-snug">
            {recap.newMatch ? 'A new match has started' : <>{plural(recap.balls, 'ball')} bowled, <span className="num">{recap.runs}</span> {recap.runs === 1 ? 'run' : 'runs'} scored</>}
          </p>
          {(bits.length > 0 || now) && <p className="mt-0.5 text-[13px] text-muted">{[...bits, now ? `now ${now}` : ''].filter(Boolean).join(' · ')}</p>}
          {onView && <button onClick={() => { onView(); onClose(); }} className="mt-1.5 h-9 text-[13px] font-semibold text-lime active:opacity-60">See what happened</button>}
        </div>
        <button onClick={onClose} aria-label="Dismiss recap" className="-mr-1 -mt-1 grid size-10 place-items-center rounded-full text-muted active:bg-white/10">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
