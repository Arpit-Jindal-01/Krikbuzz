import { Check, ChevronRight, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Avatar, TeamCrest } from '../../components/ui/Cricket';
import { Skeleton } from '../../components/ui/Feedback';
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
  <div className="mb-3 flex items-end justify-between">
    <div><h2 className="font-heading text-[13px] font-bold uppercase tracking-[0.14em] text-ink">{title}</h2>{sub && <p className="mt-0.5 text-[12px] text-muted">{sub}</p>}</div>
    {right}
  </div>
);

/* Live match context: one compact summary row, no chrome */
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
  if (!meta || !view) return <Skeleton className="h-[128px]" />;
  const live = meta.status === 'live';
  const Row = ({ t, s }: { t: typeof meta.teams.a; s: { r: string; o: string } | null }) => (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="flex min-w-0 items-center gap-2.5"><TeamCrest short={t.short} color={t.color} size={26} /><span className="truncate text-[15px] font-semibold">{t.name}</span></span>
      <span className="num text-[17px] font-bold">{s ? s.r : '–'}{s && <span className="ml-1 text-[11px] font-normal text-muted">({s.o})</span>}</span>
    </div>
  );
  return (
    <button onClick={() => go('live')} aria-label="Open the Live Match Centre" className="block w-full rounded-xl bg-white/[0.04] px-4 py-3 text-left active:bg-white/[0.07]">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className={cn('inline-flex items-center gap-1.5 font-bold tracking-wider', live ? 'text-wicket' : 'text-muted')}>
          {live && <span className="size-1.5 animate-pulse-live rounded-full bg-wicket" />}{live ? 'DEMO DATA · SIMULATED' : meta.status === 'completed' ? 'COMPLETED' : 'UPCOMING'}
        </span>
        <span className="truncate text-muted">{meta.title}</span>
      </div>
      <div className="mt-1.5 divide-y divide-line/60"><Row t={meta.teams.a} s={view.a} /><Row t={meta.teams.b} s={view.b} /></div>
      <div className="mt-2 flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[12px] text-muted"><Users size={13} />{viewers > 0 ? `${viewers} fan${viewers === 1 ? '' : 's'} discussing` : 'Be the first to join'}</span>
        <span className="inline-flex items-center gap-0.5 text-[12px] font-bold tracking-wide text-lime">JOIN DISCUSSION<ChevronRight size={14} /></span>
      </div>
    </button>
  );
}

/* Trending topics: plain scrolling labels */
export function Topics() {
  const zone = useChat((s) => s.zone);
  const topic = useChat((s) => s.topic);
  const setTopic = useChat((s) => s.setTopic);
  const topics = useMemo(() => [...(zone?.topics ?? [])].sort((a, b) => b.count - a.count), [zone]);
  if (!zone) return <Skeleton className="h-8" />;
  if (!topics.some((t) => t.count > 0)) return <p className="text-[13px] text-muted">No trending topics yet. They appear as fans talk about sixes, wickets and the teams.</p>;
  return (
    <div className="no-scrollbar -mx-4 flex items-center overflow-x-auto px-4" role="group" aria-label="Trending topics">
      {topic && <button onClick={() => setTopic(null)} aria-label="Clear topic filter" className="mr-1 inline-flex h-9 shrink-0 items-center gap-1 pr-3 text-[13px] font-semibold text-wicket active:opacity-60"><X size={14} />Clear</button>}
      {topics.map((t) => {
        const on = topic === t.id;
        return (
          <button key={t.id} onClick={() => setTopic(on ? null : t.id)} aria-pressed={on}
            className={cn('relative inline-flex h-9 shrink-0 items-center gap-1.5 pr-4 text-[14px] font-semibold transition-colors duration-200 active:opacity-60', on ? 'text-lime' : t.count ? 'text-ink' : 'text-muted')}>
            <span className={cn(on ? 'border-b-2 border-lime pb-0.5' : '')}>#{t.label.slice(1)}</span><span className="num text-[11px] font-normal text-muted">{t.count}</span>
          </button>
        );
      })}
    </div>
  );
}

/* Supporter identity: one line plus a light sheet */
export function Supporters({ onOpen }: { onOpen: () => void }) {
  const zone = useChat((s) => s.zone);
  const meta = useMatch((m) => m.meta);
  if (!zone) return <Skeleton className="h-16" />;
  const mine = zone.supporters.find((t) => t.id === zone.me?.favTeam);
  const duel = meta ? [meta.teams.a, meta.teams.b].map((t) => ({ t, s: zone.supporters.find((x) => x.id === t.id) })) : [];
  const fansTotal = duel.reduce((n, d) => n + (d.s?.fans ?? 0), 0);
  const msgTotal = duel.reduce((n, d) => n + (d.s?.messages ?? 0), 0);
  return (
    <div>
      <button onClick={onOpen} className="flex min-h-[44px] w-full items-center justify-between gap-3 text-left active:opacity-60">
        <span className="flex min-w-0 items-center gap-2.5">
          {mine ? <TeamCrest short={mine.short} color={mine.color} size={28} /> : <span className="grid size-7 place-items-center rounded-full border border-dashed border-muted text-[14px] text-muted">+</span>}
          <span className="min-w-0"><span className="block truncate text-[14px] font-semibold">{mine ? `${mine.name} supporter` : 'Pick the team you back'}</span><span className="block text-[12px] text-muted">{mine ? 'Shown beside your name' : 'Optional. Show your colours in the crowd.'}</span></span>
        </span>
        <span className="shrink-0 text-[12.5px] font-bold text-lime">{mine ? 'Change' : 'Choose'}</span>
      </button>
      {duel.length === 2 && (
        <div className="mt-3 space-y-2.5">
          {([['Supporters', 'fans', fansTotal], ['Chat share', 'messages', msgTotal]] as const).map(([label, key, total]) => (
            <div key={label}>
              <div className="mb-1 flex justify-between text-[12px]"><span>{duel[0].t.short} <b className="num">{duel[0].s?.[key] ?? 0}</b></span><span className="text-muted">{label}</span><span><b className="num">{duel[1].s?.[key] ?? 0}</b> {duel[1].t.short}</span></div>
              <div className="flex h-1 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-lime transition-[width] duration-500" style={{ width: `${total ? ((duel[0].s?.[key] ?? 0) / total) * 100 : 50}%` }} /><div className="h-full flex-1 bg-gold/70" /></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function TeamSheet({ onClose }: { onClose: () => void }) {
  const zone = useChat((s) => s.zone);
  const setTeam = useChat((s) => s.setTeam);
  const signedIn = useAuth((a) => !!a.token);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const mine = zone?.me?.favTeam ?? null;
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const pick = async (id: string | null) => {
    if (!useAuth.getState().requireAuth('Sign in to pick the team you support.')) { onClose(); return; }
    setBusy(true);
    const ok = await setTeam(id);
    setBusy(false);
    if (ok) onClose(); else setNote("Couldn't save your team. Try again.");
  };
  return (
    <div className="absolute inset-0 z-40 flex items-end bg-black/60 animate-fade-in" onClick={onClose} role="dialog" aria-modal="true" aria-label="Choose your team">
      <div onClick={(e) => e.stopPropagation()} className="w-full animate-sheet rounded-t-3xl bg-surface px-5 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
        <h3 className="font-heading text-[16px] font-bold">Who do you back?</h3>
        <p className="mb-2 text-[12.5px] text-muted">{signedIn ? 'Optional. You can change it any time.' : 'Sign in to pick the team you support.'}</p>
        <ul role="radiogroup" aria-label="Favourite team" className="divide-y divide-line">
          {(zone?.supporters ?? []).map((t) => (
            <li key={t.id}>
              <button role="radio" aria-checked={mine === t.id} disabled={busy} onClick={() => void pick(mine === t.id ? null : t.id)} className="flex min-h-[52px] w-full items-center gap-3 text-left active:opacity-60">
                <TeamCrest short={t.short} color={t.color} size={30} />
                <span className="min-w-0 flex-1"><span className="block text-[14.5px] font-semibold">{t.name}</span><span className="num text-[11.5px] text-muted">{t.fans} supporter{t.fans === 1 ? '' : 's'}</span></span>
                {mine === t.id && <Check size={18} className="text-lime" />}
              </button>
            </li>
          ))}
        </ul>
        {note && <p className="mt-2 text-[12px] text-wicket" role="alert">{note}</p>}
        <div className="mt-3 flex gap-3">
          {mine && <button disabled={busy} onClick={() => void pick(null)} className="h-11 flex-1 text-[13.5px] font-semibold text-muted active:opacity-60">Remove badge</button>}
          <button onClick={onClose} className="h-11 flex-1 text-[13.5px] font-semibold text-lime active:opacity-60">Done</button>
        </div>
      </div>
    </div>
  );
}

/* Top fans: plain rows (community points, separate from prediction points) */
const RANK_TEXT = ['text-gold', 'text-[#c9d3df]', 'text-[#d79a6b]'];
const RANK_BAR = ['bg-gold', 'bg-[#c9d3df]', 'bg-[#d79a6b]'];
export function TopFans({ onProfile }: { onProfile: (id: string) => void }) {
  const zone = useChat((s) => s.zone);
  const meId = useAuth((a) => a.user?.id);
  if (!zone) return <Skeleton className="h-40" />;
  if (!zone.topFans.length) return <p className="text-[13px] text-muted">No top fans yet. Post a message to get on the board.</p>;
  return (
    <ul className="divide-y divide-line/70">
      {zone.topFans.map((f) => (
        <li key={f.userId} className="relative">
          {f.rank <= 3 && <span className={cn('absolute inset-y-2 -left-4 w-[3px] rounded-r', RANK_BAR[f.rank - 1])} />}
          <button onClick={() => onProfile(f.userId)} className={cn('flex min-h-[56px] w-full items-center gap-3 py-2 text-left active:opacity-60', f.userId === meId && 'text-lime')}>
            <span className={cn('num w-5 shrink-0 text-center text-[15px] font-bold', f.rank <= 3 ? RANK_TEXT[f.rank - 1] : 'text-muted')}>{f.rank}</span>
            <Avatar name={f.name} size={34} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold">{f.name}{f.userId === meId && ' (you)'}</span>
              <span className="flex items-center gap-2"><SupporterBadge team={f.team} /><span className="text-[11px] text-muted">{f.contributions} post{f.contributions === 1 ? '' : 's'}</span></span>
            </span>
            <span className="text-right"><span className="num block text-[16px] font-bold text-ink">{f.points}</span><span className="text-[9.5px] uppercase tracking-wide text-muted">fan pts</span></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* Active fans */
export function ActiveFans({ onProfile }: { onProfile: (id: string) => void }) {
  const zone = useChat((s) => s.zone);
  if (!zone) return <div className="flex gap-3"><Skeleton className="size-12 rounded-full" /><Skeleton className="size-12 rounded-full" /><Skeleton className="size-12 rounded-full" /></div>;
  if (!zone.active.length) return <p className="text-[13px] text-muted">No fans active right now. Say something and you'll be the first.</p>;
  return (
    <ul className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-4">
      {zone.active.map((f) => (
        <li key={f.userId} className="w-[64px] shrink-0">
          <button onClick={() => onProfile(f.userId)} className="flex w-full flex-col items-center gap-1 active:opacity-60" aria-label={`${f.name}, ${f.online ? 'online' : 'recently active'}`}>
            <span className="relative"><Avatar name={f.name} size={44} /><span className={cn('absolute bottom-0 right-0 size-3 rounded-full border-2 border-bg transition-colors duration-500', f.online ? 'bg-success' : 'bg-muted')} /></span>
            <span className="w-full truncate text-center text-[11.5px] font-semibold">{f.name}</span>
            {f.team && <span className="num -mt-0.5 text-[9.5px] font-bold uppercase tracking-wider text-muted">{f.team.short}</span>}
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
  const Stat = ({ k, v }: { k: string; v: string | number }) => <div className="flex-1 border-t border-line px-1 pt-2.5 text-center"><div className="num text-[18px] font-bold text-lime">{v}</div><div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted">{k}</div></div>;
  return (
    <div className="absolute inset-0 z-40 flex items-end bg-black/60 animate-fade-in" onClick={onClose} role="dialog" aria-modal="true" aria-label="Fan profile">
      <div onClick={(e) => e.stopPropagation()} className="w-full animate-sheet rounded-t-3xl bg-surface p-5" style={{ paddingBottom: 'calc(var(--safe-bottom) + 20px)' }}>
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
        <button onClick={onClose} className="mt-4 h-11 w-full text-[14px] font-semibold text-lime active:opacity-60">Close</button>
      </div>
    </div>
  );
}
