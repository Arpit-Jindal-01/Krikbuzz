import { PlayerPhoto } from '../../components/ui/Player';
import { useMemo, useState } from 'react';
import { TeamCrest } from '../../components/ui/Cricket';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Card, Chip, SectionTitle } from '../../components/ui/Surface';
import { cn } from '../../lib/cn';
import { battingTeamOf, currentInnings, inningsBalls, toRecord } from '../../lib/derive';
import { scorecard } from '@krik/shared';
import { useMatch } from '../../store/match';
import { ClipboardList, CircleHelp } from 'lucide-react';
import { useAsk } from '../../store/ask';
import { useNav } from '../../store/ui';
import { openPlayerByName } from '../../lib/playerNav';

const th = 'py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted';

export function ScorecardTab() {
  const { meta, balls } = useMatch();
  const cur = currentInnings(balls);
  const [picked, setPicked] = useState<number | null>(null);
  const innings = picked ?? cur;
  const inn = useMemo(() => inningsBalls(balls, innings), [balls, innings]);
  const card = useMemo(() => (meta && inn.length ? scorecard(inn.map(toRecord), meta.config) : null), [inn, meta]);

  if (!meta) return <div className="space-y-3 px-4"><Skeleton className="h-48" /><Skeleton className="h-32" /></div>;
  if (!balls.length) return <EmptyState icon={<ClipboardList size={24} />} title="Scorecard is empty" body="It fills in as soon as the first ball is bowled." />;

  const inningsList = [...new Set(balls.map((b) => b.innings))];
  const team = battingTeamOf(meta, innings);
  const lastBall = inn[inn.length - 1];

  return (
    <div className="space-y-4 px-4 pb-6">
      <div className="flex gap-2">
        {inningsList.map((n) => {
          const t = battingTeamOf(meta, n);
          return <Chip key={n} active={n === innings} onClick={() => setPicked(n)}>{t.short} · Inns {n}</Chip>;
        })}
      </div>
      {card && lastBall && (
        <>
          <Card className="flex items-center justify-between p-4">
            <div className="flex items-center gap-3">
              <TeamCrest short={team.short} color={team.color} size={34} />
              <div className="font-heading font-semibold">{team.name}</div>
            </div>
            <div className="num text-2xl font-bold">{card.total.runs}/{card.total.wkts} <span className="text-sm font-normal text-muted">({card.total.overs})</span></div>
          </Card>

          <Card className="p-4">
            <table className="w-full table-fixed text-[13px]">
              <thead>
                <tr>
                  <th className={cn(th, 'text-left')}>Batting</th>
                  {['R', 'B', '4s', '6s', 'SR'].map((h) => <th key={h} className={cn(th, 'text-right', h === 'SR' ? 'w-[40px]' : 'w-[30px]')}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {card.batting.map((b) => (
                  <tr key={b.name} className="border-t border-line/60 align-top">
                    <td className="py-2 pr-2">
                      <button onClick={() => void openPlayerByName(b.name)} className="flex w-full items-center gap-2 text-left active:opacity-60">
                        <PlayerPhoto name={b.name} size={30} />
                        <div className="min-w-0">
                          <div className={cn('truncate font-medium', !b.out && 'text-brand')}>{b.name}{!b.out && '*'}</div>
                          <div className="truncate text-[11px] text-muted">{b.out ? b.howOut : 'not out'}</div>
                        </div>
                      </button>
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
            <p className="mt-3 border-t border-line/60 pt-3 text-[13px] text-muted">
              Extras <span className="num font-semibold text-ink">{card.extras.total}</span>{' '}
              (w {card.extras.wides}, nb {card.extras.noBalls}, b {card.extras.byes}, lb {card.extras.legByes})
            </p>
          </Card>

          <Card className="p-4">
            <table className="w-full table-fixed text-[13px]">
              <thead>
                <tr>
                  <th className={cn(th, 'text-left')}>Bowling</th>
                  {['O', 'M', 'R', 'W', 'Eco'].map((h) => <th key={h} className={cn(th, 'text-right', h === 'Eco' ? 'w-[40px]' : 'w-[32px]')}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {card.bowling.map((b) => (
                  <tr key={b.name} className="border-t border-line/60">
                    <td className="py-2 pr-2 font-medium"><span className="flex items-center gap-2"><PlayerPhoto name={b.name} size={26} /><span className="truncate">{b.name}</span></span></td>
                    <td className="num py-2 text-right">{b.overs}</td>
                    <td className="num py-2 text-right text-muted">{b.maidens}</td>
                    <td className="num py-2 text-right text-muted">{b.runs}</td>
                    <td className="num py-2 text-right font-bold">{b.wickets}</td>
                    <td className="num py-2 text-right text-muted">{b.economy.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {card.fallOfWickets.length > 0 && (
            <section>
              <SectionTitle>Fall of wickets</SectionTitle>
              <Card className="p-4 text-[13px] leading-relaxed text-muted">
                {card.fallOfWickets.map((f) => (
                  <span key={f.wicketNo} className="mr-3 inline-block">
                    <span className="num font-semibold text-ink">{f.wicketNo}-{f.runs}</span> ({f.player}, {f.overs} ov)
                  </span>
                ))}
              </Card>
            </section>
          )}

          {card.currentPartnership && (
            <section>
              <SectionTitle>Current partnership</SectionTitle>
              <Card className="flex items-center justify-between p-4 text-sm">
                <span className="truncate">{card.currentPartnership.batters.join(' & ')}</span>
                <span className="num ml-3 shrink-0 font-bold">{card.currentPartnership.runs} <span className="font-normal text-muted">({card.currentPartnership.balls})</span></span>
              </Card>
            </section>
          )}
        </>
      )}
      <section>
        <SectionTitle>Ask about this match</SectionTitle>
        <div className="flex flex-wrap gap-2">
          {['Who is the top scorer?', 'What was the last wicket?', 'How many extras?', 'Who has taken the most wickets?'].map((q) => (
            <button key={q} onClick={() => { useAsk.getState().askAbout(q); useNav.getState().go('ask'); }} className="inline-flex items-center gap-1.5 rounded-full border border-[rgb(255_255_255/0.14)] bg-surface px-3.5 py-2 text-[13px] font-medium active:scale-95">
              <CircleHelp size={13} className="text-brand" /> {q}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
