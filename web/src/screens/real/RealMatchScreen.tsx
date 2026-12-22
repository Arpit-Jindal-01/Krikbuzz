import { useCallback, useEffect, useState } from 'react';
import { TeamFlag } from '../../components/ui/TeamFlag';
import { PhotoCredit, PlayerPhoto } from '../../components/ui/Player';

/** Scorecard names carry markers such as "(c)" or a dagger; the photo lookup wants the bare name. */
const bare = (n: string) => n.replace(/\(.*?\)|[†*]/g, '').replace(/\s+/g, ' ').trim();
import { Skeleton } from '../../components/ui/Feedback';
import { TopBar } from '../../components/ui/Nav';
import { Card, Chip, SectionTitle } from '../../components/ui/Surface';
import { api } from '../../lib/api';
import { cn } from '../../lib/cn';
import { ago } from '../../lib/time';
import { useReal } from '../../store/real';
import { useNav } from '../../store/ui';

interface Innings {
  label: string;
  batting: { name: string; how: string; runs: number; balls: number; fours: number; sixes: number; sr: number }[];
  bowling: { name: string; overs: number; maidens: number; runs: number; wickets: number; eco: number }[];
}

/** Full scorecard of a real match (score data from the provider, no ball-by-ball). */
export function RealMatchScreen() {
  const pop = useNav((n) => n.pop);
  const m = useReal((s) => s.selected);
  const [innings, setInnings] = useState<Innings[] | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(0);

  const load = useCallback(async () => {
    if (!m) return;
    try {
      const r = await api<{ innings: Innings[]; updatedAt: number }>(`/api/real-matches/${encodeURIComponent(m.id)}/scorecard`);
      setInnings(r.innings);
      setUpdatedAt(r.updatedAt);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [m]);

  useEffect(() => {
    setInnings(null);
    setOpen(0);
    void load();
    const t = setInterval(() => void load(), 90_000);
    return () => clearInterval(t);
  }, [load]);

  if (!m) return <TopBar title="Match" onBack={pop} />;
  const cur = innings?.[Math.min(open, (innings?.length ?? 1) - 1)];

  return (
    <>
      <TopBar title={m.teams.map((t) => t.short).join(' vs ')} subtitle={[m.format, m.venue].filter(Boolean).join(' · ')} onBack={pop} />
      <div className="scroll-y flex-1 space-y-4 px-4 pb-6 pt-4">
        <Card tone="dark" className="p-4">
          <div className="mb-3 flex items-center gap-2">
            <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider', m.live ? 'bg-[#e5384b] text-white' : 'bg-white/15 text-white/80')}>{m.live ? 'LIVE' : 'RESULT'}</span>
            <span className="truncate text-[11px] text-white/60">{m.name}</span>
          </div>
          <div className="space-y-3">
            {m.teams.map((t) => (
              <div key={t.name} className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <TeamFlag img={t.img} short={t.short} size={40} />
                  <span className="truncate text-[16px] font-semibold">{t.name}</span>
                </div>
                <span className="num shrink-0 text-[22px] font-bold">
                  {t.score ? `${t.score.runs}/${t.score.wickets}` : '–'}
                  {t.score && <span className="ml-1 text-[12px] font-normal text-white/55">({t.score.overs})</span>}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[13px] font-medium text-lime">{m.status}</p>
        </Card>

        {innings === null && !failed && <Skeleton className="h-56 w-full" />}

        {failed && innings === null && (
          <Card className="p-4 text-[13px] leading-snug text-muted">
            The full batting and bowling card is not available right now (the free data plan has a daily limit). The score above is up to date.
            <button onClick={() => void load()} className="mt-2 block font-semibold text-brand">Try again</button>
          </Card>
        )}

        {innings && innings.length === 0 && <Card className="p-4 text-[13px] text-muted">The data provider has no batting and bowling card for this match. The score above is live.</Card>}

        {innings && innings.length > 0 && cur && (
          <>
            {innings.length > 1 && (
              <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
                {innings.map((i, k) => <Chip key={i.label + k} active={k === open} onClick={() => setOpen(k)}>{i.label}</Chip>)}
              </div>
            )}

            <section>
              <SectionTitle>Batting</SectionTitle>
              <Card className="overflow-hidden">
                <div className="grid grid-cols-[1fr_34px_34px_28px_28px_44px] gap-1 border-b border-line px-3 py-2 text-[10px] font-bold tracking-wider text-muted">
                  <span>BATTER</span><span className="text-right">R</span><span className="text-right">B</span><span className="text-right">4S</span><span className="text-right">6S</span><span className="text-right">SR</span>
                </div>
                {cur.batting.map((b) => (
                  <div key={b.name} className="grid grid-cols-[1fr_34px_34px_28px_28px_44px] items-center gap-1 border-b border-line/60 px-3 py-2 last:border-0">
                    <div className="flex min-w-0 items-center gap-2">
                      <PlayerPhoto name={bare(b.name)} size={28} />
                      <div className="min-w-0">
                        <div className="truncate text-[13.5px] font-medium">{b.name}</div>
                        <div className="truncate text-[11px] text-muted">{b.how}</div>
                      </div>
                    </div>
                    <span className="num text-right text-[14px] font-bold">{b.runs}</span>
                    <span className="num text-right text-[12px] text-muted">{b.balls}</span>
                    <span className="num text-right text-[12px] text-muted">{b.fours}</span>
                    <span className="num text-right text-[12px] text-muted">{b.sixes}</span>
                    <span className="num text-right text-[12px] text-muted">{b.sr ? b.sr.toFixed(0) : '–'}</span>
                  </div>
                ))}
              </Card>
            </section>

            {cur.bowling.length > 0 && (
              <section>
                <SectionTitle>Bowling</SectionTitle>
                <Card className="overflow-hidden">
                  <div className="grid grid-cols-[1fr_34px_28px_34px_28px_44px] gap-1 border-b border-line px-3 py-2 text-[10px] font-bold tracking-wider text-muted">
                    <span>BOWLER</span><span className="text-right">O</span><span className="text-right">M</span><span className="text-right">R</span><span className="text-right">W</span><span className="text-right">ECO</span>
                  </div>
                  {cur.bowling.map((b) => (
                    <div key={b.name} className="grid grid-cols-[1fr_34px_28px_34px_28px_44px] items-center gap-1 border-b border-line/60 px-3 py-2 last:border-0">
                      <span className="flex min-w-0 items-center gap-2"><PlayerPhoto name={bare(b.name)} size={28} /><span className="truncate text-[13.5px] font-medium">{b.name}</span></span>
                      <span className="num text-right text-[12px] text-muted">{b.overs}</span>
                      <span className="num text-right text-[12px] text-muted">{b.maidens}</span>
                      <span className="num text-right text-[12px] text-muted">{b.runs}</span>
                      <span className="num text-right text-[14px] font-bold">{b.wickets}</span>
                      <span className="num text-right text-[12px] text-muted">{b.eco ? b.eco.toFixed(1) : '–'}</span>
                    </div>
                  ))}
                </Card>
              </section>
            )}
          </>
        )}

        {innings && innings.length > 0 && <PhotoCredit />}
        {updatedAt && <p className="text-center text-[11px] text-muted">Scorecard updated {ago(updatedAt)}. The free data feed can leave out batters or innings.</p>}
      </div>
    </>
  );
}
