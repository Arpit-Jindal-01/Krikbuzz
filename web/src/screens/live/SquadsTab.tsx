import { useState } from 'react';
import { Skeleton } from '../../components/ui/Feedback';
import { TeamCrest } from '../../components/ui/Cricket';
import { PhotoCredit, PlayerPhoto } from '../../components/ui/Player';
import { openPlayerByName } from '../../lib/playerNav';
import { cn } from '../../lib/cn';
import { useMatch } from '../../store/match';

const ROLE: Record<string, string> = { bat: 'Batter', batter: 'Batter', bowl: 'Bowler', bowler: 'Bowler', ar: 'All Rounder', all_rounder: 'All Rounder', allrounder: 'All Rounder', wk: 'Wicketkeeper', wicketkeeper: 'Wicketkeeper' };
const roleOf = (r: string) => ROLE[r.toLowerCase()] ?? r.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
/** "Rohit Sharma" -> "R Sharma". */
const short = (n: string) => {
  const p = n.trim().split(/\s+/);
  return p.length < 2 ? n : `${p[0][0]} ${p.slice(1).join(' ')}`;
};

export function SquadsTab() {
  const { meta, squads } = useMatch();
  const [teamId, setTeamId] = useState<string | null>(null);
  if (!meta) return <div className="space-y-3 px-4"><Skeleton className="h-12" /><Skeleton className="h-64" /></div>;
  const teams = [meta.teams.a, meta.teams.b];
  const cur = teams.find((t) => t.id === teamId) ?? teams[0];
  const players = squads?.[cur.id] ?? [];
  return (
    <div className="px-4 pb-6">
      <div role="tablist" aria-label="Team" className="mb-4 flex rounded-xl border border-line bg-surface p-1">
        {teams.map((t) => (
          <button key={t.id} role="tab" aria-selected={cur.id === t.id} onClick={() => setTeamId(t.id)} className={cn('flex h-10 flex-1 items-center justify-center gap-2 rounded-lg text-[13px] font-semibold transition-colors', cur.id === t.id ? 'bg-lime text-on-brand' : 'text-muted')}>
            <TeamCrest short={t.short} color={t.color} size={22} />{t.name}
          </button>
        ))}
      </div>
      <ul className="grid grid-cols-3 gap-x-3 gap-y-5">
        {players.map((p) => (
          <li key={p.name}><button onClick={() => void openPlayerByName(p.name)} className="flex w-full flex-col items-center text-center active:opacity-60" aria-label={`${p.name}, open profile`}>
            <div className="relative flex h-[92px] w-full items-end justify-center overflow-hidden rounded-2xl" style={{ background: `linear-gradient(180deg, ${cur.color}55, ${cur.color}1a)` }}>
              <PlayerPhoto name={p.name} size={72} className="mb-2" />
            </div>
            <div className="mt-2 w-full truncate text-[13px] font-semibold">{short(p.name)}</div>
            <div className="text-[11px] text-muted">{roleOf(p.role)}</div>
          </button></li>
        ))}
      </ul>
      {players.length > 0 && <PhotoCredit />}
      {!players.length && <p className="py-10 text-center text-[13px] text-muted">Squad not available yet.</p>}
    </div>
  );
}
