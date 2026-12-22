import { ChevronRight, Crown, Hash, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Avatar, TeamCrest } from '../../components/ui/Cricket';
import { Skeleton } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { api } from '../../lib/api';
import { cn } from '../../lib/cn';
import { inningsBalls } from '../../lib/derive';
import { useAuth } from '../../store/auth';
import { useChat } from '../../store/chat';
import { useLive } from '../../store/live';
import { useMatch } from '../../store/match';
import { useNav } from '../../store/ui';
import { SupporterBadge } from './parts';

export const SectionTitle = ({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) => (
  <div className="mb-2.5 flex items-end justify-between">
    <div><h2 className="font-heading text-[15px] font-bold uppercase tracking-[0.08em]">{title}</h2>{sub && <p className="text-[12px] text-muted">{sub}</p>}</div>
    {right}
  </div>
);

/* Live match context */
export function MatchContext() {
  const { meta, balls } = useMatch();
  const go = useNav((n) => n.go);
  const viewers = useLive((s) => s.viewers);
  const view = useMemo(() => {
    if (!meta) return null;
    const last = (i: number) => inningsBalls(balls, i).at(-1);
    const firstIsA = meta.battingFirst === meta.teams.a.id;
    const sc = (isA: boolean) => { const b = last(isA === firstIsA ? 1 : 2); return b ? { r: `${b.score.runs}/${b.score.wkts}`, o: b.score.overs } : null; };
    return { a: sc(true), b: sc(false) };
  }, [meta, balls]);
  if (!meta || !view) return <Skeleton className="h-[148px]" />;
  const live = meta.status === 'live';
  const Row = ({ t, s }: { t: typeof meta.teams.a; s: { r: string; o: string } | null }) => (
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2.5"><TeamCrest short={t.short} color={t.color} size={30} /><span className="truncate text-[15px] font-semibold">{t.name}</span></span>
      <span className="num text-[17px] font-bold">{s ? s.r : '–'}{s && <span className="ml-1 text-[11px] font-normal text-muted">({s.o})</span>}</span>
    </div>
  );
  return (
    <button onClick={() => go('live')} aria-label="Open the Live Match Centre" className="block w-full text-left active:scale-[0.99]">
      <Card className="relative overflow-hidden border-lime/20 p-4">
        <div className="pointer-events-none absolute -right-10 -top-10 size-36 rounded-full bg-lime/10 blur-3xl" />
        <div className="relative flex items-center justify-between">
          <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold tracking-wider', live ? 'bg-wicket/15 text-wicket' : 'bg-white/10 text-muted')}>
            {live && <span className="size-1.5 animate-pulse-live rounded-full bg-wicket" />}{live ? 'LIVE NOW' : meta.status === 'completed' ? 'COMPLETED' : 'UPCOMING'} · PRACTICE
          </span>
          <span className="truncate pl-2 text-[11px] text-muted">{meta.title}</span>
        </div>
        <div className="relative mt-3 space-y-2.5"><Row t={meta.teams.a} s={view.a} /><Row t={meta.teams.b} s={view.b} /></div>
        <div className="relative mt-3 flex items-center justify-between border-t border-line pt-3">
          <span className="flex items-center gap-1.5 text-[12px] text-muted"><Users size={14} />{viewers > 0 ? `${viewers} fan${viewers === 1 ? '' : 's'} discussing` : 'Be the first to join'}</span>
          <span className="inline-flex items-center gap-0.5 rounded-lg bg-lime px-3 py-1.5 text-[11.5px] font-bold tracking-wide text-on-brand">JOIN DISCUSSION<ChevronRight size={14} /></span>
        </div>
      </Card>
    </button>
  );
}

/* Trending topics */
export function Topics() {
  const zone = useChat((s) => s.zone);
  const topic = useChat((s) => s.topic);
  const setTopic = useChat((s) => s.setTopic);
  const topics = useMemo(() => [...(zone?.topics ?? [])].sort((a, b) => b.count - a.count), [zone]);
  if (!zone) return <div className="flex gap-2"><Skeleton className="h-10 w-24" /><Skeleton className="h-10 w-24" /><Skeleton className="h-10 w-24" /></div>;
  if (!topics.some((t) => t.count > 0)) return <p className="rounded-xl border border-dashed border-line px-4 py-3 text-center text-[12.5px] text-muted">No trending topics yet. Topics appear as fans talk about sixes, wickets and the teams.</p>;
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Trending topics">
      {topic && <button onClick={() => setTopic(null)} aria-label="Clear topic filter" className="inline-flex h-10 shrink-0 items-center gap-1 rounded-full border border-wicket/40 bg-wicket/10 px-3 text-[12.5px] font-semibold text-wicket active:scale-95"><X size={14} />Clear</button>}
      {topics.map((t) => {
        const on = topic === t.id;
        return (
          <button key={t.id} onClick={() => setTopic(on ? null : t.id)} aria-pressed={on}
            className={cn('inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition-colors duration-200 active:scale-95', on ? 'border-lime bg-lime text-on-brand' : 'border-line bg-surface text-ink')}>
            <Hash size={13} className={on ? '' : 'text-lime'} />{t.label.slice(1)}<span className={cn('num text-[11px]', on ? 'opacity-70' : 'text-muted')}>{t.count}</span>
          </button>
        );
      })}
    </div>
  );
}

/* Supporter identity + friendly rivalry */
export function Supporters() {
  const zone = useChat((s) => s.zone);
  const setTeam = useChat((s) => s.setTeam);
  const meta = useMatch((m) => m.meta);
  const signedIn = useAuth((a) => !!a.token);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 3500); return () => clearTimeout(t); }, [note]);
  if (!zone) return <Skeleton className="h-40" />;
  const mine = zone.me?.favTeam ?? null;
  const pick = async (id: string | null, name: string) => {
    if (!useAuth.getState().requireAuth('Sign in to pick the team you support.')) return;
    setBusy(true);
    const ok = await setTeam(id);
    setBusy(false);
    setNote(ok ? (id ? `You now support ${name}. Your badge shows beside your name.` : 'Supporter badge removed.') : "Couldn't save your team. Try again.");
  };
  const duel = meta ? [meta.teams.a, meta.teams.b].map((t) => ({ t, s: zone.supporters.find((x) => x.id === t.id) })) : [];
  const fansTotal = duel.reduce((n, d) => n + (d.s?.fans ?? 0), 0);
  const msgTotal = duel.reduce((n, d) => n + (d.s?.messages ?? 0), 0);
  const loudest = [...zone.supporters].sort((a, b) => b.messages - a.messages)[0];
  return (
    <Card className="p-4">
      <p className="mb-2.5 text-[12.5px] text-muted">{signedIn ? 'Pick the team you back. It is optional and you can change it any time.' : 'Sign in to pick the team you support.'}</p>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Favourite team">
        {zone.supporters.map((t) => {
          const on = mine === t.id;
          return (
            <button key={t.id} role="radio" aria-checked={on} disabled={busy} onClick={() => void pick(on ? null : t.id, t.name)}
              className={cn('flex min-h-[52px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-all duration-200 active:scale-[0.97]', on ? 'border-lime bg-lime/10' : 'border-line bg-elevated')}>
              <TeamCrest short={t.short} color={t.color} size={28} />
              <span className="min-w-0"><span className="block truncate text-[13px] font-semibold">{t.name}</span><span className="num text-[11px] text-muted">{t.fans} supporter{t.fans === 1 ? '' : 's'}</span></span>
            </button>
          );
        })}
      </div>
      <p className="mt-2.5 min-h-[18px] text-[12px] font-medium text-lime" aria-live="polite">{note}</p>

      {duel.length === 2 && (
        <div className="mt-3 border-t border-line pt-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted"><span>Friendly rivalry</span>{loudest && loudest.messages > 0 && <span className="normal-case tracking-normal text-gold">Loudest: {loudest.name} fans</span>}</div>
          {([['Supporters', 'fans', fansTotal], ['Chat share', 'messages', msgTotal]] as const).map(([label, key, total]) => (
            <div key={label} className="mb-2 last:mb-0">
              <div className="mb-1 flex justify-between text-[12px]"><span>{duel[0].t.short} <b className="num">{duel[0].s?.[key] ?? 0}</b></span><span className="text-muted">{label}</span><span><b className="num">{duel[1].s?.[key] ?? 0}</b> {duel[1].t.short}</span></div>
              <div className="flex h-2 overflow-hidden rounded-full bg-elevated">
                <div className="h-full bg-lime transition-[width] duration-500" style={{ width: `${total ? ((duel[0].s?.[key] ?? 0) / total) * 100 : 50}%` }} />
                <div className="h-full flex-1 bg-gold/70" />
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* Top fans (community points, separate from prediction points) */
const MEDAL = ['bg-gold text-[#2a1e00]', 'bg-[#c9d3df] text-[#1a222c]', 'bg-[#d79a6b] text-[#2a1707]'];
export function TopFans({ onProfile }: { onProfile: (id: string) => void }) {
  const zone = useChat((s) => s.zone);
  const meId = useAuth((a) => a.user?.id);
  if (!zone) return <Skeleton className="h-52" />;
  if (!zone.topFans.length) return <Card className="px-4 py-6 text-center text-[13px] text-muted">No top fans yet. Post a message to get on the board.</Card>;
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y divide-line">
        {zone.topFans.map((f) => (
          <li key={f.userId}>
            <button onClick={() => onProfile(f.userId)} className={cn('flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-300 active:bg-white/5', f.userId === meId && 'bg-lime/[0.07]')}>
              <span className={cn('num grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-bold', f.rank <= 3 ? MEDAL[f.rank - 1] : 'bg-white/10')}>{f.rank}</span>
              <Avatar name={f.name} size={36} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 truncate text-[14px] font-semibold">{f.rank === 1 && <Crown size={13} className="shrink-0 text-gold" />}<span className="truncate">{f.name}{f.userId === meId && ' (you)'}</span></span>
                <span className="mt-0.5 flex items-center gap-2"><SupporterBadge team={f.team} /><span className="text-[11px] text-muted">{f.contributions} post{f.contributions === 1 ? '' : 's'}</span></span>
              </span>
              <span className="text-right"><span className="num block text-[17px] font-bold">{f.points}</span><span className="text-[10px] uppercase tracking-wide text-muted">fan pts</span></span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* Active fans */
export function ActiveFans({ onProfile }: { onProfile: (id: string) => void }) {
  const zone = useChat((s) => s.zone);
  if (!zone) return <div className="flex gap-3"><Skeleton className="size-14" /><Skeleton className="size-14" /><Skeleton className="size-14" /></div>;
  if (!zone.active.length) return <p className="rounded-xl border border-dashed border-line px-4 py-4 text-center text-[12.5px] text-muted">No fans active right now. Say something and you'll be the first.</p>;
  return (
    <ul className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1">
      {zone.active.map((f) => (
        <li key={f.userId} className="w-[84px] shrink-0">
          <button onClick={() => onProfile(f.userId)} className="flex w-full flex-col items-center gap-1 active:scale-95" aria-label={`${f.name}, ${f.online ? 'online' : 'recently active'}`}>
            <span className="relative"><Avatar name={f.name} size={48} /><span className={cn('absolute bottom-0 right-0 size-3.5 rounded-full border-2 border-bg transition-colors duration-500', f.online ? 'bg-success' : 'bg-muted')} /></span>
            <span className="w-full truncate text-center text-[12px] font-semibold">{f.name}</span>
            {f.team ? <span className="num text-[10px] font-bold uppercase tracking-wider text-muted">{f.team.short}</span> : <span className="h-[14px]" />}
          </button>
        </li>
      ))}
    </ul>
  );
}

/* Public profile sheet */
interface Profile { userId: string; name: string; joinedAt: string; team: { id: string; name: string; short: string; color: string } | null; community: { messages: number; points: number }; predictions: { total: number; points: number; accuracy: number } }

export function ProfileSheet({ userId, onClose }: { userId: string; onClose: () => void }) {
  const [p, setP] = useState<Profile | null | 'error'>(null);
  useEffect(() => {
    let off = false;
    api<Profile>(`/api/users/${userId}/public`).then((r) => !off && setP(r)).catch(() => !off && setP('error'));
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', key);
    return () => { off = true; removeEventListener('keydown', key); };
  }, [userId, onClose]);
  const Stat = ({ k, v }: { k: string; v: string | number }) => <div className="flex-1 rounded-xl bg-elevated px-3 py-2.5 text-center"><div className="num text-[18px] font-bold text-lime">{v}</div><div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">{k}</div></div>;
  return (
    <div className="absolute inset-0 z-40 flex items-end bg-black/60 animate-fade-in" onClick={onClose} role="dialog" aria-modal="true" aria-label="Fan profile">
      <div onClick={(e) => e.stopPropagation()} className="w-full animate-sheet rounded-t-3xl border border-line bg-surface p-5" style={{ paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}>
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20" />
        {p === null ? <Skeleton className="h-40" /> : p === 'error' ? <p className="py-8 text-center text-[13px] text-muted">Couldn't load this profile.</p> : (
          <>
            <div className="flex items-center gap-3">
              <Avatar name={p.name} size={56} />
              <div className="min-w-0"><div className="truncate font-heading text-[18px] font-bold">{p.name}</div><SupporterBadge team={p.team} className="mt-1" /><div className="mt-1 text-[11px] text-muted">Joined {new Date(p.joinedAt).toLocaleDateString([], { month: 'short', year: 'numeric' })}</div></div>
            </div>
            <div className="mt-4 text-[10px] font-semibold uppercase tracking-wider text-muted">Fan Zone</div>
            <div className="mt-1.5 flex gap-2"><Stat k="Fan points" v={p.community.points} /><Stat k="Posts" v={p.community.messages} /></div>
            <div className="mt-3 text-[10px] font-semibold uppercase tracking-wider text-muted">Predictions</div>
            <div className="mt-1.5 flex gap-2"><Stat k="Points" v={p.predictions.points} /><Stat k="Picks" v={p.predictions.total} /><Stat k="Accuracy" v={`${p.predictions.accuracy}%`} /></div>
          </>
        )}
        <button onClick={onClose} className="mt-4 h-11 w-full rounded-xl border border-line text-[14px] font-semibold active:bg-white/5">Close</button>
      </div>
    </div>
  );
}
