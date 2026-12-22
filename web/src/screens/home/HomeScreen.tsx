import { Bell, CalendarDays, ChevronRight, MessageCircle, Target, Trophy } from 'lucide-react';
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
    const fmt = (b: (typeof balls)[number] | undefined) => (b ? { runs: b.score.runs, wkts: b.score.wkts, overs: b.score.overs } : null);
    const battingFirstA = meta.battingFirst === meta.teams.a.id;
    const f = fmt(first[first.length - 1]);
    const s2 = fmt(second[second.length - 1]);
    return {
      scoreA: battingFirstA ? f : s2,
      scoreB: battingFirstA ? s2 : f,
      status: last ? (resultOf(meta, last) ?? (last.score.target != null && !last.score.complete ? `Need ${last.score.runsNeeded} from ${last.score.ballsLeft} balls · RRR ${last.score.rrr?.toFixed(2)}` : 'First innings in progress')) : 'Starting soon',
      last6: balls.slice(-6),
    };
  }, [meta, balls]);

  if (error && !meta) return <Card className="overflow-hidden"><ErrorState message={error} onRetry={retry} /></Card>;
  if (!meta || !view) return <Skeleton className="h-48 w-full" />;
  return (
    <button onClick={() => go('live')} className="block w-full text-left active:scale-[0.99]" aria-label={`Open practice match ${meta.title}`}>
      <Card key={fxKey} className={cn('relative overflow-hidden p-4', fxKind && `bloom-${fxKind}`)}>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[12px] text-muted">{meta.title}</span>
          <span className="shrink-0 rounded-full bg-brand/12 px-2 py-0.5 text-[10px] font-bold tracking-wider text-brand">PRACTICE</span>
        </div>
        <div className="mt-3 space-y-2">
          {([[meta.teams.a, view.scoreA], [meta.teams.b, view.scoreB]] as const).map(([t, sc]) => (
            <div key={t.id} className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <TeamCrest short={t.short} color={t.color} size={30} />
                <span className="truncate text-[15px] font-semibold">{t.name}</span>
              </div>
              <span className="num shrink-0 text-[16px] font-bold">{sc ? `${sc.runs}/${sc.wkts}` : '–'}{sc && <span className="ml-1 text-[11px] font-normal text-muted">({sc.overs})</span>}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 text-[13px] font-medium text-brand">{view.status}</div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-line pt-3">
          <div className="flex gap-1.5" aria-label="Last six balls">
            {view.last6.map((b) => <BallChip key={b.seq} value={chipOf(b)} size="sm" />)}
          </div>
          <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand">Ball by ball <ChevronRight size={14} /></span>
        </div>
      </Card>
    </button>
  );
}

function Tile({ icon, title, sub, onClick }: { icon: React.ReactNode; title: string; sub: string; className?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-start gap-2 rounded-[10px] border border-line bg-surface p-3.5 text-left shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-transform active:scale-[0.97]">
      <span className="grid size-9 place-items-center rounded-full bg-brand/10 text-brand">{icon}</span>
      <span>
        <span className="block font-heading text-[14px] font-semibold leading-tight">{title}</span>
        <span className="block text-[11px] text-muted">{sub}</span>
      </span>
    </button>
  );
}

type Group = 'live' | 'recent' | 'upcoming';
const GROUPS: { id: Group; label: string }[] = [{ id: 'live', label: 'Live' }, { id: 'recent', label: 'Recent' }, { id: 'upcoming', label: 'Upcoming' }];
const groupOf = (m: RealMatch): Group => (m.upcoming ? 'upcoming' : m.live ? 'live' : 'recent');
const startsText = (iso: string) => {
  const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return Number.isNaN(d.getTime()) ? 'Starts soon' : `Starts ${d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`;
};

function MatchRow({ m }: { m: RealMatch }) {
  const push = useNav((n) => n.push);
  const g = groupOf(m);
  const open = () => { if (g === 'upcoming') return; useReal.getState().select(m); push('realMatch'); };
  return (
    <Card role={g === 'upcoming' ? undefined : 'button'} tabIndex={g === 'upcoming' ? undefined : 0} onClick={open} onKeyDown={(e) => { if (e.key === 'Enter') open(); }} className={cn('p-4', g !== 'upcoming' && 'cursor-pointer active:scale-[0.99]')}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[12px] text-muted">{m.format && <b className="mr-1.5 font-semibold text-ink/70">{m.format}</b>}{m.name.replace(/,.*$/, '')}</span>
        {g === 'live' && <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-wicket/12 px-2 py-0.5 text-[10px] font-bold tracking-wider text-wicket"><span className="size-1.5 animate-pulse-live rounded-full bg-wicket" />LIVE</span>}
      </div>
      <div className="mt-3 space-y-2">
        {m.teams.map((t) => (
          <div key={t.name} className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <TeamFlag img={t.img} short={t.short} size={30} />
              <span className="truncate text-[15px] font-semibold">{t.name}</span>
            </div>
            <span className="num shrink-0 text-[16px] font-bold">{t.score ? `${t.score.runs}/${t.score.wickets}` : '–'}{t.score && <span className="ml-1 text-[11px] font-normal text-muted">({t.score.overs})</span>}</span>
          </div>
        ))}
      </div>
      <div className={cn('mt-3 line-clamp-2 text-[13px] font-medium leading-snug', g === 'live' ? 'text-wicket' : 'text-brand')}>{g === 'upcoming' ? startsText(m.date) : m.status}</div>
      {g !== 'upcoming' && (
        <div className="mt-3 flex items-center justify-between border-t border-line pt-3 text-[12px] font-semibold text-brand">
          <span>Scorecard</span><ChevronRight size={15} />
        </div>
      )}
    </Card>
  );
}

/** Real matches from a public cricket API: refreshed every ~20 minutes on the server. Hidden when not configured. */
function RealMatches() {
  const [data, setData] = useState<{ matches: RealMatch[]; updatedAt: number | null } | null>(null);
  const [tab, setTab] = useState<Group | null>(null);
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
  const counts: Record<Group, number> = { live: 0, recent: 0, upcoming: 0 };
  data.matches.forEach((m) => { counts[groupOf(m)] += 1; });
  const current: Group = tab ?? (counts.live ? 'live' : counts.recent ? 'recent' : 'upcoming');
  const list = data.matches.filter((m) => groupOf(m) === current);
  return (
    <div>
      <div role="tablist" aria-label="Matches" className="flex items-center gap-2 overflow-x-auto">
        {GROUPS.map((g) => (
          <button key={g.id} role="tab" aria-selected={current === g.id} onClick={() => setTab(g.id)} className={cn('rounded-full px-4 py-2 text-[13px] font-semibold transition-colors active:scale-95', current === g.id ? 'bg-brand text-white' : 'bg-surface text-muted ring-1 ring-line')}>
            {g.label}{counts[g.id] > 0 && <span className="ml-1.5 opacity-70">{counts[g.id]}</span>}
          </button>
        ))}
        <button onClick={() => push('schedule')} className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-surface px-3.5 py-2 text-[13px] font-semibold text-brand ring-1 ring-line active:scale-95">
          <CalendarDays size={15} /> Schedule
        </button>
      </div>
      <div className="mt-3 space-y-3">
        {list.length ? list.map((m) => <MatchRow key={m.id} m={m} />) : <Card className="p-5 text-center text-[13px] text-muted">{current === 'live' ? 'No live matches right now.' : current === 'upcoming' ? 'No upcoming matches listed.' : 'No recent results yet.'}</Card>}
      </div>
      {data.updatedAt && <p className="mt-2 text-[11px] text-muted">Scores updated {ago(data.updatedAt)}.</p>}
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
          <SectionTitle>Practice match</SectionTitle>
          <Featured />
          <p className="mt-1.5 text-[11px] text-muted">A practice match that never stops, so you can predict, chat and ask questions any time.</p>
        </div>

        <div>
          <SectionTitle>Quick access</SectionTitle>
          <div className="grid grid-cols-3 gap-3">
            <Tile icon={<Target size={18} />} title="Prediction Arena" sub="+10 exact" className="bg-gradient-to-br from-[#ff9a3c] to-[#e8553d]" onClick={() => go('predict')} />
            <Tile icon={<Trophy size={18} />} title="Leaderboard" sub="Top fans" className="bg-gradient-to-br from-[#16b384] to-[#0b8f68]" onClick={() => go('predict')} />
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
