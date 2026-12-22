import { useEffect, useState } from 'react';
import { TeamCrest } from '../../components/ui/Cricket';
import { ErrorState, Skeleton } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { PhotoCredit, PlayerAvatar } from '../../components/ui/Player';
import { api, ApiError } from '../../lib/api';
import { cachedPhoto } from '../../lib/playerRepo';
import { cn } from '../../lib/cn';
import { useNav } from '../../store/ui';

interface Team { id: string; name: string; short: string; color: string }
interface Profile {
  id: number; name: string; role: string; bowlingStyle: string | null; team: Team; scope: string;
  batting: { innings: number; runs: number; balls: number; fours: number; sixes: number; highest: number; fifties: number; dismissals: number; average: number | null; strikeRate: number | null };
  bowling: { innings: number; balls: number; overs: string; runs: number; wickets: number; best: string | null; economy: number | null; average: number | null };
  form: { runs: number; balls: number; matchId: string }[];
}

export const ROLE: Record<string, string> = { bat: 'Batter', wk: 'Wicketkeeper', ar: 'All-rounder', bowl: 'Bowler' };
const dash = (v: number | string | null) => (v == null ? '–' : v);

const Stats = ({ items }: { items: [string, number | string | null][] }) => (
  <dl className="grid grid-cols-4 gap-y-4 max-[360px]:grid-cols-3">
    {items.map(([k, v]) => (
      <div key={k}><dd className="num text-[20px] font-bold leading-none">{dash(v)}</dd><dt className="mt-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted">{k}</dt></div>
    ))}
  </dl>
);

const Heading = ({ children }: { children: React.ReactNode }) => <h2 className="mb-3 mt-7 border-t border-line pt-4 font-heading text-[12.5px] font-bold uppercase tracking-[0.14em]">{children}</h2>;

export function PlayerScreen() {
  const id = useNav((n) => n.playerId);
  const pop = useNav((n) => n.pop);
  const [p, setP] = useState<Profile | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (id == null) return;
    let off = false;
    setP(null); setErr(null);
    api<Profile>(`/api/players/${id}`).then((r) => !off && setP(r)).catch((e: ApiError) => !off && setErr(e.status === 404 ? 'This player was not found.' : "Couldn't load this profile."));
    return () => { off = true; };
  }, [id, tries]);

  const photo = p ? cachedPhoto(p.name) : null;
  return (
    <>
      <TopBar title={p?.name ?? 'Player'} onBack={pop} />
      <div className="scroll-y min-h-0 flex-1 px-4 pb-10 pt-5">
        {err ? <ErrorState message={err} onRetry={() => setTries((t) => t + 1)} /> : !p ? (
          <div className="space-y-4"><div className="flex gap-4"><Skeleton className="size-24 rounded-full" /><div className="flex-1 space-y-2 pt-2"><Skeleton className="h-6 w-2/3" /><Skeleton className="h-4 w-1/2" /></div></div><Skeleton className="h-24" /><Skeleton className="h-24" /></div>
        ) : (
          <>
            <div className="flex items-center gap-4">
              <PlayerAvatar name={p.name} size="xl" shape="circle" team={p.team} />
              <div className="min-w-0">
                <h1 className="font-heading text-[24px] font-bold leading-tight">{p.name}</h1>
                <p className="mt-1 flex items-center gap-2 text-[14px] text-muted"><TeamCrest short={p.team.short} color={p.team.color} size={20} />{p.team.name}</p>
                <p className="mt-1 text-[13px]"><b className="text-lime">{ROLE[p.role] ?? p.role}</b>{p.bowlingStyle && <span className="text-muted"> · {p.bowlingStyle}</span>}</p>
              </div>
            </div>
            {photo && <p className="mt-2 text-[10.5px] text-muted">Photo: {photo.credit}, <a className="underline" href={photo.page} target="_blank" rel="noreferrer">{photo.license}</a></p>}

            <Heading>Batting</Heading>
            {p.batting.innings === 0 ? <p className="text-[13px] text-muted">Has not batted yet.</p> : (
              <Stats items={[['Inns', p.batting.innings], ['Runs', p.batting.runs], ['High', p.batting.highest], ['Avg', p.batting.average], ['SR', p.batting.strikeRate], ['4s', p.batting.fours], ['6s', p.batting.sixes], ['50s', p.batting.fifties]]} />
            )}
            {p.form.length > 0 && (
              <div className="mt-5">
                <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-wider text-muted">Recent innings</div>
                <ul className="flex flex-wrap gap-2">
                  {p.form.map((f, i) => (
                    <li key={i} className={cn('num rounded-lg px-2.5 py-1.5 text-[13px] font-bold', f.runs >= 30 ? 'bg-lime/15 text-lime' : 'bg-elevated')}>{f.runs}<span className="ml-1 text-[11px] font-normal text-muted">({f.balls})</span></li>
                  ))}
                </ul>
              </div>
            )}

            <Heading>Bowling</Heading>
            {p.bowling.innings === 0 ? <p className="text-[13px] text-muted">Has not bowled yet.</p> : (
              <Stats items={[['Inns', p.bowling.innings], ['Overs', p.bowling.overs], ['Wkts', p.bowling.wickets], ['Best', p.bowling.best], ['Econ', p.bowling.economy], ['Avg', p.bowling.average], ['Runs', p.bowling.runs]]} />
            )}

            <p className="mt-8 text-[11.5px] leading-relaxed text-muted">{p.scope}. These are not career records. Formats are not mixed: everything here comes from the T20-style matches played in this app.</p>
            <PhotoCredit />
          </>
        )}
      </div>
    </>
  );
}
