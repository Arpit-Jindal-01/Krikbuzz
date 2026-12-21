import { PlayerPhoto } from '../ui/Player';
import { Sparkles, X } from 'lucide-react';
import type { ReactNode } from 'react';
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
export function InsightCard({ line, source, facts }: { line: string | null; source: 'ai' | 'template' | null; facts: string[] }) {
  return (
    <Card tone="brand" className="p-4">
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">
        <Sparkles size={13} /> {source === 'ai' ? 'AI insight' : 'Match insight'}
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

export function RecapCard({ recap, onClose }: { recap: Recap; onClose: () => void }) {
  const parts = [
    `${recap.wickets} wicket${recap.wickets === 1 ? '' : 's'}`,
    `${recap.runs} run${recap.runs === 1 ? '' : 's'}`,
  ];
  return (
    <div role="status" className="mx-4 mb-3 animate-fade-up rounded-2xl border border-brand/40 bg-brand/10 p-3.5">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-brand">While you were away</div>
          <p className="mt-1 text-[15px] font-medium">
            You missed {recap.balls} ball{recap.balls === 1 ? '' : 's'}: {parts.join(', ')}
          </p>
          {(recap.sixes > 0 || recap.fours > 0) && (
            <p className="mt-0.5 text-[13px] text-muted">
              {[recap.sixes ? `${recap.sixes} six${recap.sixes === 1 ? '' : 'es'}` : '', recap.fours ? `${recap.fours} four${recap.fours === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <button onClick={onClose} aria-label="Dismiss recap" className="grid size-8 place-items-center rounded-full text-muted hover:bg-elevated hover:text-ink">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
