import { ArrowUp, MessageSquareText } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BallChip } from '../../components/ui/Cricket';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Chip } from '../../components/ui/Surface';
import { cn } from '../../lib/cn';
import { ballLabel, chipOf, describeBall, groupOvers } from '../../lib/derive';
import type { BallMsg } from '../../lib/realtime';
import { useMatch, type CommentaryI18n } from '../../store/match';
import { useSettings, type Lang } from '../../store/ui';

type Filter = 'all' | 'wickets' | 'boundaries';
const LANGS: [Lang, string][] = [['en', 'EN'], ['hi', 'हिं'], ['hinglish', 'Hinglish']];

function textFor(b: BallMsg, c: CommentaryI18n | undefined, lang: Lang): string {
  if (lang === 'hi' && c?.hi) return c.hi;
  if (lang === 'hinglish' && c?.hinglish) return c.hinglish;
  return c?.en ?? describeBall(b);
}

export function CommentaryTab() {
  const { balls, commentary, lastLiveSeq, meta } = useMatch();
  const lang = useSettings((s) => s.lang);
  const setSettings = useSettings((s) => s.set);
  const [filter, setFilter] = useState<Filter>('all');
  const [away, setAway] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  const hasI18n = useMemo(() => Object.values(commentary).some((c) => c.hi || c.hinglish), [commentary]);

  const groups = useMemo(() => {
    const g = groupOvers(balls).reverse();
    if (filter === 'all') return g;
    const keep = (b: BallMsg) => (filter === 'wickets' ? !!b.wicket : b.runsBat === 4 || b.runsBat === 6);
    return g.map((o) => ({ ...o, balls: o.balls.filter(keep) })).filter((o) => o.balls.length);
  }, [balls, filter]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const on = () => setAway(el.scrollTop > 320);
    el.addEventListener('scroll', on, { passive: true });
    return () => el.removeEventListener('scroll', on);
  }, []);

  if (!meta) return <div className="space-y-3 px-4"><Skeleton className="h-20" /><Skeleton className="h-20" /></div>;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto px-4 pb-3 [scrollbar-width:none]">
        {(['all', 'wickets', 'boundaries'] as Filter[]).map((f) => (
          <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : f === 'wickets' ? 'Wickets' : 'Boundaries'}</Chip>
        ))}
        {hasI18n && (
          <div className="ml-auto flex shrink-0 rounded-full border border-line bg-surface p-0.5" role="group" aria-label="Commentary language">
            {LANGS.map(([id, label]) => (
              <button key={id} onClick={() => setSettings({ lang: id })} aria-pressed={lang === id} className={cn('rounded-full px-2.5 py-1 text-xs font-medium', lang === id ? 'bg-brand text-bg' : 'text-muted')}>{label}</button>
            ))}
          </div>
        )}
      </div>

      <div ref={scroller} className="scroll-y min-h-0 flex-1 px-4 pb-6">
        {groups.length === 0 && (
          <EmptyState icon={<MessageSquareText size={24} />} title={filter === 'all' ? 'No commentary yet' : 'Nothing here yet'} body={filter === 'all' ? 'Ball-by-ball commentary appears as the match goes on.' : 'No matching balls so far. Switch back to All.'} />
        )}
        {groups.map((o) => (
          <section key={`${o.innings}-${o.over}`} aria-label={`Over ${o.over + 1}`} className="mb-4">
            <div className="sticky top-0 z-10 -mx-4 mb-1 flex items-center justify-between bg-bg/95 px-4 py-2 backdrop-blur">
              <div>
                <span className="font-heading text-sm font-semibold">Over {o.over + 1}</span>
                <span className="ml-2 text-xs text-muted">{o.bowler}</span>
              </div>
              <div className="num text-xs text-muted">{o.runs} runs{o.wickets ? ` · ${o.wickets} wkt` : ''} · {o.score}</div>
            </div>
            <ul>
              {[...o.balls].reverse().map((b) => {
                const tag = b.wicket ? 'WICKET' : b.runsBat === 6 ? 'SIX' : b.runsBat === 4 ? 'FOUR' : null;
                return (
                  <li key={b.seq} className={cn('flex gap-3 border-b border-line/50 py-3', b.seq === lastLiveSeq && 'animate-fade-up')}>
                    <div className="flex w-10 shrink-0 flex-col items-center gap-1.5">
                      <span className="num text-[11px] text-muted">{ballLabel(b)}</span>
                      <BallChip value={chipOf(b)} size="sm" />
                    </div>
                    <div className="min-w-0 flex-1">
                      {tag && (
                        <span className={cn('mb-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider', b.wicket ? 'bg-wicket/20 text-wicket' : 'bg-brand/20 text-brand')}>{tag}</span>
                      )}
                      <p className="text-[14px] leading-snug">{textFor(b, commentary[b.seq], lang)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {away && (
        <button
          onClick={() => scroller.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 animate-fade-up items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-bg shadow-lg active:scale-95"
        >
          <ArrowUp size={15} /> Jump to latest
        </button>
      )}
    </div>
  );
}
