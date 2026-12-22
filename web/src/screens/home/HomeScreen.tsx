import { Bell, CalendarDays, ChevronRight, Lock, MessageCircle, Search, Sparkles, Target, Trophy, Users } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Avatar, BallChip, RollingNumber, TeamCrest } from '../../components/ui/Cricket';
import { ErrorState, Skeleton } from '../../components/ui/Feedback';
import { BallMark } from '../../components/ui/Logo';
import { TeamFlag } from '../../components/ui/TeamFlag';
import { Card } from '../../components/ui/Surface';
import { api } from '../../lib/api';
import { cn } from '../../lib/cn';
import { battingTeamOf, chipOf, inningsBalls, resultOf } from '../../lib/derive';
import { useNow } from '../../lib/hooks';
import { ago } from '../../lib/time';
import type { Bucket } from '../../lib/types';
import { useAsk } from '../../store/ask';
import { useAuth } from '../../store/auth';
import { useChat } from '../../store/chat';
import { useLive } from '../../store/live';
import { useMatch } from '../../store/match';
import { useNotifs } from '../../store/notifs';
import { sameOver, usePredict } from '../../store/predict';
import { useReal, type RealMatch } from '../../store/real';
import { useNav } from '../../store/ui';

const stagger = (i: number): CSSProperties => ({ animationDelay: `${i * 60}ms` });

function Section({ i, title, children }: { i: number; title: string; children: ReactNode }) {
  return (
    <section style={stagger(i)} className="animate-fade-up">
      <h2 className="mb-2.5 font-heading text-[15px] font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

const Pulse = () => <span className="size-1.5 animate-pulse-live rounded-full bg-wicket" />;

/* A. Header */

function Header() {
  const user = useAuth((s) => s.user);
  const guest = useAuth((s) => s.status === 'guest');
  const leaveGuest = useAuth((s) => s.leaveGuest);
  const unread = useNotifs((s) => s.unread);
  const { push, go } = useNav();
  return (
    <header className="z-10 flex shrink-0 items-center justify-between border-b border-line bg-bg/95 px-4 pb-2.5 backdrop-blur" style={{ paddingTop: 'calc(var(--safe-top) + 10px)' }}>
      <div className="flex items-center gap-2">
        <BallMark size={30} />
        <span className="font-heading text-[19px] font-bold tracking-tight">Krikbuzz <span className="text-lime">Live</span></span>
      </div>
      <div className="flex items-center gap-0.5">
        <button onClick={() => go('ask')} aria-label="Search and ask about a match" className="grid size-11 place-items-center rounded-full text-ink active:scale-95 active:bg-white/10"><Search size={21} /></button>
        <button onClick={() => push('notifications')} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} className="relative grid size-11 place-items-center rounded-full text-ink active:scale-95 active:bg-white/10">
          <Bell size={21} />
          {unread > 0 && <span className="absolute right-2.5 top-2.5 size-2.5 rounded-full bg-lime ring-2 ring-bg" />}
        </button>
        {guest ? (
          <button onClick={leaveGuest} className="ml-1 h-9 rounded-full bg-lime px-4 text-[13px] font-bold text-on-brand active:scale-95">Sign in</button>
        ) : (
          <button onClick={() => push('profile')} aria-label="Profile" className="ml-1 rounded-full active:scale-95"><Avatar name={user?.name ?? '?'} size={36} /></button>
        )}
      </div>
    </header>
  );
}

/* B. Matches carousel */

type Status = 'live' | 'upcoming' | 'completed';
interface CardData {
  key: string;
  status: Status;
  title: string;
  tag?: string;
  teams: { name: string; node: ReactNode; score: string | null; overs: string | null }[];
  situation: string;
  onOpen: () => void;
}

const utc = (iso: string) => new Date(/Z|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
const startsText = (iso: string) => {
  const d = utc(iso);
  return Number.isNaN(d.getTime()) ? 'Starts soon' : `Starts ${d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`;
};

function StatusBadge({ s }: { s: Status }) {
  if (s === 'live') return <span className="inline-flex items-center gap-1.5 rounded-full bg-wicket/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-wicket"><Pulse />LIVE</span>;
  if (s === 'upcoming') return <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-bold tracking-wider text-gold">UPCOMING</span>;
  return <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold tracking-wider text-muted">COMPLETED</span>;
}

function MatchCard({ c }: { c: CardData }) {
  return (
    <Card role="button" tabIndex={0} onClick={c.onOpen} onKeyDown={(e) => { if (e.key === 'Enter') c.onOpen(); }} className="w-[84%] max-w-[340px] shrink-0 snap-start cursor-pointer p-4 transition-transform active:scale-[0.97]">
      <div className="flex items-center justify-between gap-2">
        <StatusBadge s={c.status} />
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted">
          {c.tag && <b className="shrink-0 rounded bg-lime/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-lime">{c.tag}</b>}
          <span className="truncate">{c.title}</span>
        </span>
      </div>
      <div className="mt-3 space-y-2.5">
        {c.teams.map((t) => (
          <div key={t.name} className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">{t.node}<span className="truncate text-[15px] font-semibold">{t.name}</span></div>
            <span className="num shrink-0 text-[17px] font-bold">{t.score ?? '–'}{t.overs && <span className="ml-1 text-[11px] font-normal text-muted">({t.overs})</span>}</span>
          </div>
        ))}
      </div>
      <p className={cn('mt-3 line-clamp-2 min-h-[34px] text-[12.5px] font-medium leading-snug', c.status === 'live' ? 'text-lime' : c.status === 'upcoming' ? 'text-gold' : 'text-muted')}>{c.situation}</p>
    </Card>
  );
}

function useRealMatches() {
  const [data, setData] = useState<{ matches: RealMatch[]; updatedAt: number | null } | null | 'error'>(null);
  useEffect(() => {
    let off = false;
    const load = () => api<{ enabled: boolean; matches: RealMatch[]; updatedAt: number | null }>('/api/real-matches')
      .then((r) => !off && setData({ matches: r.enabled ? r.matches : [], updatedAt: r.updatedAt }))
      .catch(() => !off && setData((d) => d ?? 'error'));
    void load();
    const t = setInterval(load, 5 * 60_000);
    return () => { off = true; clearInterval(t); };
  }, []);
  return data;
}

function Carousel({ real }: { real: ReturnType<typeof useRealMatches> }) {
  const { meta, balls } = useMatch();
  const { go, push } = useNav();
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const touched = useRef(false);

  const cards = useMemo(() => {
    const out: CardData[] = [];
    const rm = real && real !== 'error' ? real.matches : [];
    const openReal = (m: RealMatch) => () => {
      if (m.upcoming) { push('schedule'); return; }
      useReal.getState().select(m);
      push('realMatch');
    };
    const toCard = (m: RealMatch): CardData => ({
      key: m.id,
      status: m.upcoming ? 'upcoming' : m.live ? 'live' : 'completed',
      title: `${m.format ? `${m.format} · ` : ''}${m.name.replace(/,.*$/, '')}`,
      teams: m.teams.map((t) => ({ name: t.name, node: <TeamFlag img={t.img} short={t.short} size={30} />, score: t.score ? `${t.score.runs}/${t.score.wickets}` : null, overs: t.score ? String(t.score.overs) : null })),
      situation: m.upcoming ? startsText(m.date) : m.status || (m.live ? 'In progress' : 'Match ended'),
      onOpen: openReal(m),
    });
    out.push(...rm.filter((m) => m.live).map(toCard));
    if (meta) {
      const first = inningsBalls(balls, 1);
      const second = inningsBalls(balls, 2);
      const last = balls[balls.length - 1];
      const aFirst = meta.battingFirst === meta.teams.a.id;
      const fmt = (b: (typeof balls)[number] | undefined) => (b ? { s: `${b.score.runs}/${b.score.wkts}`, o: b.score.overs } : null);
      const f = fmt(first[first.length - 1]);
      const s2 = fmt(second[second.length - 1]);
      const sc = (isA: boolean) => (isA === aFirst ? f : s2);
      out.push({
        key: 'practice',
        status: meta.status === 'live' ? 'live' : meta.status === 'completed' ? 'completed' : 'upcoming',
        tag: 'DEMO DATA',
        title: meta.title,
        teams: [meta.teams.a, meta.teams.b].map((t, i) => ({ name: t.name, node: <TeamCrest short={t.short} color={t.color} size={30} />, score: sc(i === 0)?.s ?? null, overs: sc(i === 0)?.o ?? null })),
        situation: last ? (resultOf(meta, last) ?? (last.score.target != null && !last.score.complete ? `Need ${last.score.runsNeeded} from ${last.score.ballsLeft} balls · RRR ${last.score.rrr?.toFixed(2)}` : 'First innings in progress')) : 'Starting soon',
        onOpen: () => go('live'),
      });
    }
    out.push(...rm.filter((m) => m.upcoming).map(toCard));
    out.push(...rm.filter((m) => m.ended).map(toCard));
    return out;
  }, [real, meta, balls, go, push]);

  // The practice card can arrive after the real ones and land before them: keep the first card in view
  // unless the user has already started swiping.
  const firstKey = cards[0]?.key;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && !touched.current) el.scrollLeft = 0;
  }, [firstKey]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const mark = () => { touched.current = true; };
    el.addEventListener('pointerdown', mark, { passive: true });
    el.addEventListener('wheel', mark, { passive: true });
    const on = () => {
      const first = el.firstElementChild as HTMLElement | null;
      if (!first) return;
      setActive(Math.max(0, Math.min(cards.length - 1, Math.round(el.scrollLeft / (first.offsetWidth + 12)))));
    };
    el.addEventListener('scroll', on, { passive: true });
    return () => { el.removeEventListener('scroll', on); el.removeEventListener('pointerdown', mark); el.removeEventListener('wheel', mark); };
  }, [cards.length]);

  if (!cards.length && !meta) return <div className="flex gap-3"><Skeleton className="h-[170px] w-[84%] shrink-0" /><Skeleton className="h-[170px] w-[40%] shrink-0" /></div>;
  const updated = real && real !== 'error' && real.updatedAt ? real.updatedAt : null;
  return (
    <div>
      <div ref={scroller} style={{ overflowAnchor: 'none' }} className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-4 px-4 pb-1">
        {cards.map((c) => <MatchCard key={c.key} c={c} />)}
      </div>
      {cards.length > 1 && (
        <div className="mt-2.5 flex items-center justify-center gap-1.5" aria-hidden="true">
          {cards.map((c, i) => <span key={c.key} className={cn('h-1.5 rounded-full transition-all duration-300', i === active ? 'w-5 bg-lime' : 'w-1.5 bg-white/20')} />)}
        </div>
      )}
      <p className="mt-2 text-center text-[11px] text-muted">
        {real === 'error' ? 'Real match scores are unavailable right now.' : updated ? `Real scores updated ${ago(updated)}${Date.now() - updated > 90 * 60_000 ? ' · DATA DELAYED' : ''}. The DEMO DATA match is simulated and runs all day.` : 'The DEMO DATA match is simulated and runs all day.'}
      </p>
    </div>
  );
}

/* C. Quick access */

function QuickAccess() {
  const { go, push, setIntent } = useNav();
  const items: { label: string; icon: ReactNode; run: () => void }[] = [
    { label: 'Teams', icon: <Users size={16} />, run: () => { setIntent({ liveSub: 'squads' }); go('live'); } },
    { label: 'Predictions', icon: <Target size={16} />, run: () => { setIntent({ predictTab: 'arena' }); go('predict'); } },
    { label: 'Leaderboard', icon: <Trophy size={16} />, run: () => { setIntent({ predictTab: 'board' }); go('predict'); } },
    { label: 'Fan Zone', icon: <MessageCircle size={16} />, run: () => go('fans') },
    { label: 'Schedule', icon: <CalendarDays size={16} />, run: () => push('schedule') },
  ];
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" aria-label="Quick access">
      {items.map((it) => (
        <button key={it.label} onClick={it.run} className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border border-line bg-surface px-4 text-[13px] font-semibold text-ink transition-transform active:scale-[0.96] active:bg-elevated">
          <span className="text-lime">{it.icon}</span>{it.label}
        </button>
      ))}
    </div>
  );
}

/* D. Featured live match */

function Featured() {
  const { meta, balls, error, retry, commentary } = useMatch();
  const go = useNav((s) => s.go);
  const fxKind: undefined = undefined; // celebrations are limited to the Live view of the Live tab
  const fxKey = 0;
  const view = useMemo(() => {
    if (!meta) return null;
    const last = balls[balls.length - 1];
    if (!last) return { empty: true as const };
    const inn = last.innings;
    const bat = battingTeamOf(meta, inn);
    const other = bat.id === meta.teams.a.id ? meta.teams.b : meta.teams.a;
    const firstInn = inningsBalls(balls, 1);
    const firstScore = inn === 2 ? firstInn[firstInn.length - 1] : undefined;
    return {
      empty: false as const,
      bat, other, last, inn,
      otherScore: firstScore ? `${firstScore.score.runs}/${firstScore.score.wkts}` : null,
      status: resultOf(meta, last) ?? (last.score.target != null && !last.score.complete ? `${bat.name} need ${last.score.runsNeeded} from ${last.score.ballsLeft} balls` : last.score.complete ? 'Innings complete' : `${bat.name} batting first`),
      recent: balls.slice(-6),
      line: commentary[last.seq]?.en ?? null,
      ai: commentary[last.seq]?.source === 'ai',
    };
  }, [meta, balls, commentary]);

  if (error && !meta) return <Card className="overflow-hidden"><ErrorState message={error} onRetry={retry} /></Card>;
  if (!meta || !view) return <Skeleton className="h-[300px] w-full" />;
  if (view.empty) return <Card className="p-5 text-center text-[13px] text-muted">The demo match is about to start. The first ball arrives in a moment.</Card>;
  const { bat, other, last } = view;
  return (
    <Card key={fxKey} className={cn('relative overflow-hidden border-lime/20 bg-gradient-to-br from-elevated via-surface to-surface p-5', fxKind && `bloom-${fxKind}`)}>
      <div className="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-lime/15 blur-3xl" />
      <div className="relative flex items-center justify-between gap-2">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-wicket/15 px-2.5 py-1 text-[10px] font-bold tracking-wider text-wicket"><Pulse />DEMO DATA · SIMULATED</span>
        <span className="truncate text-[11px] text-muted">{meta.title}</span>
      </div>
      <div className="relative mt-4 flex items-center gap-2.5">
        <TeamCrest short={bat.short} color={bat.color} size={36} />
        <div className="min-w-0">
          <div className="truncate font-heading text-[16px] font-semibold leading-tight">{bat.name}</div>
          <div className="text-[11px] text-muted">{view.inn === 1 ? '1st innings' : '2nd innings'} · batting</div>
        </div>
      </div>
      <div className="relative mt-2 flex items-end justify-between">
        <div className="flex items-baseline text-[64px] font-bold leading-none tracking-tight text-ink">
          <RollingNumber value={last.score.runs} />
          <span className="mx-1 text-muted">/</span>
          <RollingNumber value={last.score.wkts} />
        </div>
        <div className="pb-1.5 text-right">
          <div className="num text-[22px] font-bold">{last.score.overs}</div>
          <div className="text-[11px] text-muted">of {meta.config.maxOvers} overs</div>
        </div>
      </div>
      <div className="relative mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
        <span>Run rate <b className="num text-ink">{last.score.rr.toFixed(2)}</b></span>
        {last.score.target != null && <span>Target <b className="num text-ink">{last.score.target}</b></span>}
        {last.score.rrr != null && !last.score.complete && <span>Required <b className="num text-gold">{last.score.rrr.toFixed(2)}</b></span>}
        <span>{other.name} <b className="num text-ink">{view.otherScore ?? 'yet to bat'}</b></span>
      </div>
      <p className="relative mt-2.5 text-[14px] font-semibold text-lime" aria-live="polite">{view.status}</p>
      <div className="relative mt-3 flex items-center gap-1.5" aria-label="Last six balls">
        {view.recent.map((b, i) => <BallChip key={b.seq} value={chipOf(b)} size="sm" highlight={i === view.recent.length - 1} />)}
      </div>
      {view.line && (
        <p className="relative mt-3 line-clamp-2 rounded-xl bg-white/5 px-3 py-2 text-[12.5px] leading-snug text-ink/90">
          {view.ai && <span className="mr-1.5 rounded bg-lime/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-lime">AI</span>}{view.line}
        </p>
      )}
      <button onClick={() => go('live')} className="relative mt-4 flex h-12 w-full items-center justify-center gap-1.5 rounded-xl bg-lime font-heading text-[15px] font-bold text-on-brand transition-transform active:scale-[0.97]">
        Open Match Centre <ChevronRight size={18} />
      </button>
    </Card>
  );
}

/* E. Prediction preview */

const BUCKETS: { id: Bucket; label: string }[] = [{ id: '0-5', label: '0–5 runs' }, { id: '6-10', label: '6–10 runs' }, { id: '11+', label: '11+ runs' }];

export function PredictionPreview() {
  const { open, mine, skew, submitting, submit } = usePredict();
  const { balls, meta } = useMatch();
  const { go, setIntent } = useNav();
  const now = useNow(500);
  const [picked, setPicked] = useState<Bucket | null>(null);
  const last = balls[balls.length - 1];
  const live = meta?.status === 'live';
  const inPlay = last && !last.score.complete ? { cycle: last.cycle, innings: last.innings, over: last.over } : null;
  const openNow = open && !sameOver(open, inPlay) ? open : null;
  const myOpen = openNow ? mine.find((p) => sameOver(p, openNow)) : undefined;
  const remaining = openNow ? Math.max(0, openNow.closesAt! - (now + skew)) : 0;
  const locked = !!myOpen;
  const canPick = !!openNow && !locked && remaining > 0;
  const chosen = myOpen?.bucket ?? picked;
  useEffect(() => setPicked(null), [openNow?.cycle, openNow?.innings, openNow?.over]);

  const status = !live ? 'Predictions open when a match is in play.' : locked ? `Locked in: ${BUCKETS.find((b) => b.id === myOpen!.bucket)?.label}. Good luck!` : openNow ? (remaining > 0 ? `Closes in ${Math.ceil(remaining / 1000)}s` : 'Window closed') : 'Over in play. The next over opens soon.';
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="font-heading text-[17px] font-bold">Call the Over</div>
          <div className="mt-0.5 text-[12px] text-muted">{openNow ? `Over ${openNow.over + 1} · +10 exact, +3 close` : inPlay ? `Over ${inPlay.over + 1} in play` : '+10 exact, +3 close'}</div>
        </div>
        {canPick && <span className="num rounded-full bg-lime/15 px-2.5 py-1 text-[12px] font-bold text-lime">{Math.ceil(remaining / 1000)}s</span>}
        {locked && <Lock size={18} className="text-lime" />}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs in this over">
        {BUCKETS.map((b) => {
          const sel = chosen === b.id;
          return (
            <button
              key={b.id}
              role="radio"
              aria-checked={sel}
              disabled={!canPick}
              onClick={() => setPicked(b.id)}
              className={cn('h-14 rounded-xl border text-[14px] font-bold transition-all duration-150 active:scale-[0.97] disabled:active:scale-100', sel ? 'border-lime bg-lime/15 text-lime shadow-[0_0_18px_-4px_rgb(199_243_107/0.7)]' : 'border-line bg-elevated text-ink disabled:opacity-60')}
            >
              {b.label}
            </button>
          );
        })}
      </div>
      <p className={cn('mt-3 text-[12px]', locked ? 'font-semibold text-lime' : 'text-muted')}>{status}</p>
      <div className="mt-3 flex gap-2">
        {canPick && picked && (
          <button disabled={submitting} onClick={async () => { if (picked) await submit(picked); }} className="h-11 flex-1 rounded-xl bg-lime font-heading text-[14px] font-bold text-on-brand transition-transform active:scale-[0.97] disabled:opacity-60">{submitting ? 'Saving…' : 'Lock it in'}</button>
        )}
        <button onClick={() => { setIntent({ predictTab: 'arena' }); go('predict'); }} className={cn('h-11 rounded-xl border border-line px-4 text-[13px] font-semibold text-ink transition-transform active:scale-[0.97]', !(canPick && picked) && 'flex-1')}>Enter Prediction Arena</button>
      </div>
    </Card>
  );
}

/* F. Leaderboard preview */

export function LeaderboardPreview() {
  const board = usePredict((s) => s.board);
  const loadBoard = usePredict((s) => s.loadBoard);
  const meId = useAuth((s) => s.user?.id);
  const { go, setIntent } = useNav();
  useEffect(() => { void loadBoard(); }, [loadBoard, meId]);
  const top = board?.top.slice(0, 3) ?? [];
  const meOutside = board?.me && !top.some((r) => r.userId === board.me!.userId) ? board.me : null;
  const row = (r: NonNullable<typeof board>['top'][number]) => {
    const me = r.userId === meId;
    return (
      <li key={r.userId} className={cn('flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors', me ? 'bg-lime/10 ring-1 ring-lime/40' : 'bg-elevated')}>
        <span className={cn('num grid size-7 place-items-center rounded-full text-[13px] font-bold', r.rank === 1 ? 'bg-gold text-[#2a1e00]' : r.rank === 2 ? 'bg-[#c9d3df] text-[#1a222c]' : r.rank === 3 ? 'bg-[#d79a6b] text-[#2a1707]' : 'bg-white/10 text-ink')}>{r.rank}</span>
        <Avatar name={r.name} size={34} />
        <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">{r.name}{me && <span className="ml-1.5 text-[11px] font-bold text-lime">YOU</span>}</span>
        <span className="num text-[15px] font-bold">{r.points}<span className="ml-1 text-[10px] font-normal text-muted">pts</span></span>
      </li>
    );
  };
  return (
    <Card className="p-4">
      {!board ? <Skeleton className="h-[168px]" /> : !top.length ? (
        <div className="py-5 text-center">
          <Trophy size={26} className="mx-auto text-gold" />
          <p className="mt-2 text-[14px] font-semibold">No one is on the board yet</p>
          <p className="mt-1 text-[12px] text-muted">Predict an over to take the first spot.</p>
        </div>
      ) : (
        <ul className="space-y-2">
          {top.map(row)}
          {meOutside && <><li aria-hidden="true" className="text-center text-[11px] text-muted">···</li>{row(meOutside)}</>}
        </ul>
      )}
      <button onClick={() => { setIntent({ predictTab: 'board' }); go('predict'); }} className="mt-3 flex h-11 w-full items-center justify-center gap-1 rounded-xl border border-line text-[13px] font-semibold text-ink transition-transform active:scale-[0.97]">View Full Leaderboard <ChevronRight size={16} /></button>
    </Card>
  );
}

/* G. Fan Zone preview */

function FanZonePreview() {
  const messages = useChat((s) => s.messages);
  const loading = useChat((s) => s.loading);
  const viewers = useLive((s) => s.viewers);
  const go = useNav((s) => s.go);
  const recent = messages.filter((m) => !m.pending).slice(-3);
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-muted"><span className="size-2 rounded-full bg-success" />{viewers > 0 ? `${viewers} fan${viewers === 1 ? '' : 's'} online` : 'Fan chat is open'}</span>
      </div>
      {loading && !recent.length ? <Skeleton className="h-[120px]" /> : !recent.length ? (
        <div className="py-4 text-center">
          <MessageCircle size={24} className="mx-auto text-muted" />
          <p className="mt-2 text-[13px] text-muted">No messages yet. Start the conversation.</p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {recent.map((m) => (
            <li key={m.id} className="flex items-start gap-2.5">
              <Avatar name={m.name} size={30} />
              <div className="min-w-0 flex-1 rounded-xl rounded-tl-sm bg-elevated px-3 py-2">
                <div className="text-[11px] font-semibold text-lime">{m.name}</div>
                <div className="line-clamp-2 break-words text-[13px] leading-snug">{m.text}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <button onClick={() => go('fans')} className="mt-3 flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-white/10 text-[13px] font-semibold text-ink transition-transform active:scale-[0.97]"><MessageCircle size={16} />Join Conversation</button>
    </Card>
  );
}

/* H. Ask the Match */

function AskPreview() {
  const { balls, meta } = useMatch();
  const go = useNav((s) => s.go);
  const last = balls[balls.length - 1];
  const chips = useMemo(() => {
    const q = ["What's the score?", 'Who is bowling?'];
    if (last) {
      q.unshift(`How is ${last.batter} doing?`);
      if (last.score.target != null && !last.score.complete) q.push('What does the chasing team need?');
      else q.push('What was the last wicket?');
    } else q.push('Who is batting?');
    return q.slice(0, 4);
  }, [last?.batter, last?.score.target, last?.score.complete, !!last]); // eslint-disable-line react-hooks/exhaustive-deps
  const ask = (q: string) => { useAsk.getState().askAbout(q); go('ask'); };
  return (
    <Card className="relative overflow-hidden border-lime/20 p-4">
      <div className="pointer-events-none absolute -left-10 -top-10 size-36 rounded-full bg-lime/10 blur-3xl" />
      <div className="relative flex items-center gap-2.5">
        <span className="grid size-9 place-items-center rounded-xl bg-lime/15 text-lime"><Sparkles size={18} /></span>
        <div>
          <div className="font-heading text-[16px] font-bold">Ask the Match</div>
          <div className="text-[11.5px] text-muted">{meta ? 'Answers come only from this match’s ball data' : 'Ask about scores, batters and bowlers'}</div>
        </div>
      </div>
      <div className="relative mt-3 flex flex-wrap gap-2">
        {chips.map((q) => <button key={q} onClick={() => ask(q)} className="rounded-full border border-line bg-elevated px-3.5 py-2 text-left text-[12.5px] font-medium transition-transform active:scale-[0.96]">{q}</button>)}
      </div>
      <button onClick={() => go('ask')} className="relative mt-3 flex h-12 w-full items-center justify-between rounded-xl border border-line bg-bg px-4 text-left transition-transform active:scale-[0.98]">
        <span className="text-[13px] text-muted">Ask about this match…</span>
        <span className="inline-flex items-center gap-1 rounded-lg bg-lime px-3 py-1.5 text-[12px] font-bold text-on-brand">Ask AI</span>
      </button>
    </Card>
  );
}

/* Home */

export function HomeScreen() {
  const real = useRealMatches();
  return (
    <>
      <Header />
      <div className="scroll-y flex-1 space-y-6 px-4 pb-8 pt-4">
        <Section i={0} title="Matches"><Carousel real={real} /></Section>
        <div style={stagger(1)} className="animate-fade-up"><QuickAccess /></div>
        <Section i={2} title="Featured match"><Featured /></Section>
        <Section i={3} title="Prediction Arena"><PredictionPreview /></Section>
        <Section i={4} title="Leaderboard"><LeaderboardPreview /></Section>
        <Section i={5} title="Fan Zone"><FanZonePreview /></Section>
        <Section i={6} title="Ask the Match AI"><AskPreview /></Section>
      </div>
    </>
  );
}
