import { Search as SearchIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { TeamCrest } from '../../components/ui/Cricket';
import { Skeleton } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { PlayerAvatar } from '../../components/ui/Player';
import { api } from '../../lib/api';
import { useNav } from '../../store/ui';
import { ROLE } from './PlayerScreen';

interface Item { id: number; name: string; role: string; bowlingStyle: string | null; team: { id: string; name: string; short: string; color: string } }

export function SearchScreen() {
  const pop = useNav((n) => n.pop);
  const openPlayer = useNav((n) => n.openPlayer);
  const [q, setQ] = useState('');
  const [res, setRes] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);

  useEffect(() => {
    const t = q.trim();
    setFailed(false);
    if (t.length < 2) { setRes(null); return; }
    let off = false;
    const h = setTimeout(() => {
      api<{ players: Item[] }>(`/api/players/search?q=${encodeURIComponent(t)}`)
        .then((r) => !off && setRes(r.players))
        .catch(() => !off && setFailed(true));
    }, 220);
    return () => { off = true; clearTimeout(h); };
  }, [q]);

  const loading = q.trim().length >= 2 && res === null && !failed;
  return (
    <>
      <TopBar title="Search" onBack={pop} />
      <div className="px-4 pb-2 pt-3">
        <label className="relative block">
          <span className="sr-only">Search players and teams</span>
          <SearchIcon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players or teams" enterKeyHint="search" autoComplete="off" spellCheck={false}
            className="h-12 w-full rounded-full border border-white/15 bg-white/[0.04] pl-11 pr-11 text-[15px] outline-none transition-colors placeholder:text-muted/70 focus:border-lime focus:ring-2 focus:ring-lime/20" />
          {q && <button type="button" onClick={() => { setQ(''); input.current?.focus(); }} aria-label="Clear search" className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted active:bg-white/10"><X size={18} /></button>}
        </label>
      </div>
      <div className="scroll-y min-h-0 flex-1 px-4 pb-8">
        {failed ? <p className="py-10 text-center text-[13px] text-muted">Search is unavailable right now. Check your connection and try again.</p>
          : loading ? <div className="space-y-3 pt-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
          : res === null ? <p className="py-10 text-center text-[13px] text-muted">Type at least 2 letters. Try a player ("kohli") or a team ("australia").</p>
          : res.length === 0 ? <p className="py-10 text-center text-[13px] text-muted">No players match “{q.trim()}”.</p>
          : (
            <ul className="divide-y divide-line/60" aria-label="Search results">
              {res.map((p) => (
                <li key={p.id}>
                  <button onClick={() => openPlayer(p.id)} className="flex min-h-[64px] w-full items-center gap-3 py-2 text-left active:opacity-60">
                    <PlayerAvatar name={p.name} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold">{p.name}</span>
                      <span className="flex items-center gap-1.5 text-[12px] text-muted"><TeamCrest short={p.team.short} color={p.team.color} size={14} />{p.team.name} · {ROLE[p.role] ?? p.role}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
      </div>
    </>
  );
}
