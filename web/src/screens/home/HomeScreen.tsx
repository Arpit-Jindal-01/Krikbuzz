import { Bell, ChevronRight, MessageCircle, Target, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BallChip, Avatar, TeamCrest } from '../../components/ui/Cricket';
import { ErrorState, Skeleton } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { Card, SectionTitle } from '../../components/ui/Surface';
import { api } from '../../lib/api';
import { chipOf, inningsBalls, resultOf } from '../../lib/derive';
import type { MatchMeta } from '../../lib/types';
import { useAuth } from '../../store/auth';
import { useFx } from '../../store/fx';
import { cn } from '../../lib/cn';
import { useMatch } from '../../store/match';
import { useNotifs } from '../../store/notifs';
import { useStats } from '../../store/stats';
import { useNav } from '../../store/ui';
import { ago } from '../../lib/time';
import { TeamFlag } from '../../components/ui/TeamFlag';
import { useReal, type RealMatch } from '../../store/real';

function ScoreSide({ team, score, align }: { team: MatchMeta['teams']['a']; score: string | null; align: 'left' | 'right' }) {
  return (
    <div className={align === 'right' ? 'flex flex-col items-end gap-1' : 'flex flex-col items-start gap-1'}>
      <TeamCrest short={team.short} color={team.color} size={44} />
      <div className="text-[12px] font-semibold tracking-wide text-white/70">{team.short}</div>
      {score ? <div className="font-mono text-[26px] font-bold leading-none">{score}</div> : <div className="text-[13px] font-medium leading-[26px] text-white/45">Yet to bat</div>}
    </div>
  );
}

function Featured() {
  const { meta, balls, error, retry } = useMatch();
  const go = useNav((s) => s.go);
  const fxKind = useFx((f) => f.current?.kind);
  const fxKey = useFx((f) => f.current?.id ?? 0);
  const view = useMemo(() => {
    if (!meta) return null;
    const first = inningsBalls(balls, 1);
    const second = inningsBalls(balls, 2);
    const last = balls[balls.length - 1];
    const fmt = (b: (typeof balls)[number] | undefined) => (b ? `${b.score.runs}/${b.score.wkts}` : null);
    const battingFirstA = meta.battingFirst === meta.teams.a.id;
    const f = fmt(first[first.length - 1]);
    const s = fmt(second[second.length - 1]);
    return {
      scoreA: battingFirstA ? f : s,
      scoreB: battingFirstA ? s : f,
      overs: last?.score.overs,
      status: last ? (resultOf(meta, last) ?? (last.score.target != null && !last.score.complete ? `Need ${last.score.runsNeeded} from ${last.score.ballsLeft} balls · RRR ${last.score.rrr?.toFixed(2)}` : 'First innings in progress')) : 'Starting soon',
      last6: balls.slice(-6),
    };
  }, [meta, balls]);

  if (error && !meta) return <Card className="overflow-hidden"><ErrorState message={error} onRetry={retry} /></Card>;
  if (!meta || !view) return <Skeleton className="h-52 w-full" />;
  return (
    <button onClick={() => go('live')} className="block w-full text-left active:scale-[0.99]" aria-label={`Open live match ${meta.title}`}>
      <Card key={fxKey} tone="dark" className={cn('relative overflow-hidden p-4', fxKind && `bloom-${fxKind}`)}>
        <div className="pointer-events-none absolute -right-10 -top-10 size-40 rounded-full bg-brand/40 blur-3xl" />
        <div className="relative flex items-center justify-between">
          <span className="inline-flex items-center rounded-md bg-white/15 px-2 py-[2px] font-heading text-[10px] font-bold tracking-[0.14em] text-white">DEMO</span>
          <span className="truncate pl-3 text-[11px] text-white/60">{meta.title}</span>
        </div>
        <div className="relative mt-4 flex items-end justify-between">
          <ScoreSide team={meta.teams.a} score={view.scoreA} align="left" />
          <div className="pb-1 text-center text-[11px] text-white/50">
            vs
            {view.overs && <div className="mt-1 font-mono text-xs text-white/70">{view.overs} ov</div>}
          </div>
          <ScoreSide team={meta.teams.b} score={view.scoreB} align="right" />
        </div>
        <div className="relative mt-3 text-center text-[13px] font-medium text-lime">{view.status}</div>
        <div className="relative mt-3 flex items-center justify-between gap-2">
          <div className="flex gap-1.5" aria-label="Last six balls">
            {view.last6.map((b) => <BallChip key={b.seq} value={chipOf(b)} size="sm" />)}
          </div>
          <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-white/80">Watch demo <ChevronRight size={14} /></span>
        </div>
      </Card>
    </button>
  );
}

function Tile({ icon, title, sub, className, onClick }: { icon: React.ReactNode; title: string; sub: string; className: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`flex flex-col items-start gap-2 rounded-2xl p-3.5 text-left text-white shadow-md transition-transform active:scale-[0.97] ${className}`}>
      <span className="grid size-9 place-items-center rounded-xl bg-white/25">{icon}</span>
      <span>
        <span className="block font-heading text-[14px] font-semibold leading-tight">{title}</span>
        <span className="block text-[11px] text-white/80">{sub}</span>
      </span>
    </button>
  );
}

/** Real matches from a public cricket API: score only, refreshed every ~16 minutes on the server. Hidden when not configured. */
function RealMatches() {
  const [data, setData] = useState<{ matches: RealMatch[]; updatedAt: number | null } | null>(null);
  const push = useNav((n) => n.push);
  useEffect(() => {
    let off = false;
    const load = () => api<{ enabled: boolean; matches: RealMatch[]; updatedAt: number | null }>('/api/real-matches')
      .then((r) => !off && setData(r.enabled ? { matches: r.matches, updatedAt: r.updatedAt } : null))
      .catch(() => undefined);
    void load();
    const t = setInterval(load, 5 * 60_000);
    return () => { off = true; clearInterval(t); };
  }, []);
  if (!data?.matches.length) return null;
  return (
    <div>
      <SectionTitle>Real matches</SectionTitle>
      <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
        {data.matches.map((m) => (
          <Card key={m.id} role="button" tabIndex={0} onClick={() => { useReal.getState().select(m); push('realMatch'); }} onKeyDown={(e) => { if (e.key === 'Enter') { useReal.getState().select(m); push('realMatch'); } }} className="w-[78%] shrink-0 cursor-pointer p-4 active:scale-[0.99]">
            <div className="mb-2 flex items-center gap-2">
              <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider', m.live ? 'bg-wicket/15 text-wicket' : 'bg-elevated text-muted')}>{m.live ? 'LIVE' : 'RESULT'}</span>
              {m.format && <span className="text-[10px] font-semibold tracking-wider text-muted">{m.format}</span>}
            </div>
            <div className="truncate text-[12px] text-muted">{m.name}</div>
            <div className="mt-2 space-y-1.5">
              {m.teams.map((t) => {
                const sc = t.score;
                return (
                  <div key={t.name} className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <TeamFlag img={t.img} short={t.short} size={28} />
                      <span className="truncate text-[14px] font-medium">{t.name}</span>
                    </div>
                    <span className="num shrink-0 text-[15px] font-bold">{sc ? `${sc.runs}/${sc.wickets}` : '–'}{sc && <span className="ml-1 text-[11px] font-normal text-muted">({sc.overs})</span>}</span>
                  </div>
                );
              })}
            </div>
            <div className="mt-2.5 line-clamp-2 text-[12px] leading-snug text-brand">{m.status}</div>
            <div className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-muted">Full scorecard <ChevronRight size={13} /></div>
          </Card>
        ))}
      </div>
      {data.updatedAt && <p className="mt-1.5 text-[11px] text-muted">Real scores, updated {ago(data.updatedAt)}.</p>}
    </div>
  );
}

function Others({ liveId }: { liveId: string | null }) {
  const [list, setList] = useState<MatchMeta[] | null>(null);
  useEffect(() => {
    let off = false;
    api<{ matches: MatchMeta[] }>('/api/matches').then((r) => !off && setList(r.matches.filter((m) => m.id !== liveId))).catch(() => !off && setList([]));
    return () => { off = true; };
  }, [liveId]);
  if (!list) return <Skeleton className="h-24 w-full" />;
  if (!list.length) return null;
  return (
    <>
      <SectionTitle>Upcoming &amp; recent</SectionTitle>
      <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
        {list.map((m) => {
          const done = m.status === 'completed';
          const sc = (id: string) => m.innings.find((i) => i.battingTeam === id)?.score;
          return (
            <Card key={m.id} className="w-[210px] shrink-0 p-3.5">
              <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted">{done ? 'Completed' : m.startsAt ? new Date(m.startsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'Upcoming'}</div>
              {[m.teams.a, m.teams.b].map((t) => (
                <div key={t.id} className="flex items-center gap-2 py-1">
                  <TeamCrest short={t.short} color={t.color} size={26} />
                  <span className="flex-1 truncate text-[13px] font-semibold">{t.short}</span>
                  {done && sc(t.id) && <span className="font-mono text-[13px]">{sc(t.id)!.runs}/{sc(t.id)!.wkts}</span>}
                </div>
              ))}
              <div className="mt-1.5 truncate text-[11px] text-muted">{m.venue}</div>
            </Card>
          );
        })}
      </div>
    </>
  );
}

export function HomeScreen() {
  const user = useAuth((s) => s.user);
  const guest = useAuth((s) => s.status === 'guest');
  const leaveGuest = useAuth((s) => s.leaveGuest);
  const unread = useNotifs((s) => s.unread);
  const { stats, load } = useStats();
  const { go, push } = useNav();
  const matchId = useMatch((s) => s.matchId);
  // A different account on the same device must never see the previous account's numbers.
  useEffect(() => {
    useStats.getState().reset();
    void load();
  }, [load, user?.id]);

  return (
    <>
      <TopBar
        title={<span className="font-heading tracking-tight">Krikbuzz <span className="text-lime">Live</span></span>}
        right={
          <div className="flex items-center gap-2">
            <button onClick={() => push('notifications')} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} className="relative grid size-10 place-items-center rounded-full text-white hover:bg-white/15 active:scale-95">
              <Bell size={20} />
              {unread > 0 && <span className="absolute right-2 top-2 size-2.5 rounded-full bg-lime ring-2 ring-brand-deep" />}
            </button>
            {guest ? (
              <button onClick={leaveGuest} className="h-9 rounded-full bg-lime px-4 text-[13px] font-bold text-[#1d1550] active:scale-95">Sign in</button>
            ) : (
              <button onClick={() => push('profile')} aria-label="Profile" className="rounded-full active:scale-95"><Avatar name={user?.name ?? '?'} size={38} /></button>
            )}
          </div>
        }
      />
      <div className="scroll-y flex-1 space-y-5 px-4 pb-6 pt-4">
        <RealMatches />

        <div>
          <SectionTitle>Demo match · simulated</SectionTitle>
          <Featured />
          <p className="mt-1.5 text-[11px] text-muted">A simulated match that never stops, for trying predictions, chat and Ask. Real matches are above.</p>
        </div>

        <div>
          <SectionTitle>Quick access</SectionTitle>
          <div className="grid grid-cols-3 gap-3">
            <Tile icon={<Target size={18} />} title="Prediction Arena" sub="+10 exact" className="bg-gradient-to-br from-[#ff9a3c] to-[#e8553d]" onClick={() => go('predict')} />
            <Tile icon={<Trophy size={18} />} title="Leaderboard" sub="Top fans" className="bg-gradient-to-br from-[#8b5cf6] to-[#5a2fdc]" onClick={() => go('predict')} />
            <Tile icon={<MessageCircle size={18} />} title="Fan Zone" sub="Live chat" className="bg-gradient-to-br from-[#2bb673] to-[#1b8f9a]" onClick={() => go('fans')} />
          </div>
        </div>

        <div>
          <SectionTitle>My stats</SectionTitle>
          <button onClick={() => (guest ? leaveGuest() : push('profile'))} className="block w-full text-left active:scale-[0.99]">
            <Card className="grid grid-cols-3 divide-x divide-line p-4">
              {guest ? (
                <div className="col-span-3 text-center text-[13px] text-muted"><span className="font-semibold text-brand">Sign in</span> to predict overs, earn points and see your rank.</div>
              ) : !stats ? (
                <Skeleton className="col-span-3 h-12" />
              ) : (
                [
                  ['Points', stats.points],
                  ['Rank', stats.rank ? `#${stats.rank}` : '–'],
                  ['Accuracy', stats.scored ? `${stats.accuracy}%` : '–'],
                ].map(([k, v]) => (
                  <div key={k} className="px-2 text-center">
                    <div className="font-mono text-[22px] font-bold text-brand">{v}</div>
                    <div className="text-[11px] text-muted">{k}</div>
                  </div>
                ))
              )}
            </Card>
          </button>
          {stats && stats.predictions === 0 && <p className="mt-2 text-center text-xs text-muted">Make your first over prediction to get on the board.</p>}
        </div>

        <Others liveId={matchId} />
      </div>
    </>
  );
}
