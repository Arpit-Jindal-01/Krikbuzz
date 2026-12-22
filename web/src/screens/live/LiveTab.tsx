import { useMemo } from 'react';
import { BallRow, RecapCard } from '../../components/match/Parts';
import { RollingNumber, TeamCrest } from '../../components/ui/Cricket';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { battingTeamOf, currentInnings, describeBall, groupOvers, inningsBalls, liveView, resultOf } from '../../lib/derive';
import { useFx } from '../../store/fx';
import { useFxAllowed } from '../../lib/fxScope';
import { useMatch } from '../../store/match';
import { cn } from '../../lib/cn';
import { BarChart3, CalendarDays, ChevronRight, Clock, ListOrdered, MessageCircle, Sparkles, Table2 } from 'lucide-react';
import { PredictionPreview } from '../home/HomeScreen';
import { isHighlight } from './HighlightsTab';
import { CommentaryItem, KeyStats, LiveTables, OverSummary, SectionHead, WinProbability, commentText, winProbability } from './LiveSections';
import { useLive } from '../../store/live';
import { useNav } from '../../store/ui';

const KIND_LABEL = { batting: 'Batting', bowling: 'Bowling', turning_point: 'Turning point' } as const;

/** Three deterministic highlights of each finished innings in this cycle (wording may be AI-polished, facts never are). */
function SummaryCard({ cycle }: { cycle: number }) {
  const summaries = useMatch((s) => s.summaries).filter((s) => s.cycle === cycle).sort((a, b) => b.innings - a.innings);
  if (!summaries.length) return null;
  return (
    <>
      {summaries.map((s) => (
        <Card key={s.innings} tone="brand" className="animate-fade-up p-4">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand">Innings {s.innings} summary</div>
                      </div>
          <p className="mt-1.5 text-[15px] font-semibold leading-snug">{s.headline}</p>
          <ul className="mt-3 space-y-2.5">
            {s.highlights.map((h) => (
              <li key={h.kind} className="rounded-xl bg-surface px-3 py-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-muted">{KIND_LABEL[h.kind]}</div>
                <div className="mt-0.5 text-[14px] leading-snug">{h.text}</div>
                <div className="mt-1 text-[11px] text-muted">Based on {h.receipts.length} {h.receipts.length === 1 ? 'ball' : 'balls'}</div>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </>
  );
}

export function LiveTab({ setSub }: { setSub?: (s: 'commentary' | 'highlights' | 'graphs' | 'scorecard' | 'points') => void }) {
  const goTab = useNav((n) => n.go);
  const push = useNav((n) => n.push);
  const viewers = useLive((l) => l.viewers);
  const { meta, balls, commentary, lastLiveSeq, recap, recapAt, dismissRecap } = useMatch();
  const allowed = useFxAllowed();
  const fxKind = useFx((f) => (allowed ? f.current?.kind : undefined));
  const innings = currentInnings(balls);
  const inn = useMemo(() => inningsBalls(balls, innings), [balls, innings]);
  const last = balls[balls.length - 1];
  const groups = useMemo(() => groupOvers(inn), [inn]);
  const recent = useMemo(() => balls.slice(-6).reverse(), [balls]);
  const hl = useMemo(() => balls.filter(isHighlight).slice(-3).reverse(), [balls]);
  const view = useMemo(
    () => (meta ? liveView(inn, { ...meta.config, target: last?.score.target ?? null }) : null),
    [inn, meta, last],
  );

  if (!meta) return <div className="space-y-3 px-4"><Skeleton className="h-44" /><Skeleton className="h-16" /><Skeleton className="h-28" /></div>;
  if (!last || !view) {
    return (
      <EmptyState
        icon={<Clock size={24} />}
        title={meta.status === 'upcoming' ? 'Match not started' : 'No balls yet'}
        body={meta.startsAt && meta.status === 'upcoming' ? `Starts ${new Date(meta.startsAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Ball-by-ball updates will appear here.'}
      />
    );
  }

  const s = last.score;
  const team = battingTeamOf(meta, innings);
  const result = resultOf(meta, last);
  const maxBalls = meta.config.maxOvers * 6;
  const chase = s.target != null;
  const status =
    result ??
    (chase && !s.complete
      ? `Need ${s.runsNeeded} from ${s.ballsLeft} ball${s.ballsLeft === 1 ? '' : 's'}${s.rrr != null ? ` · RRR ${s.rrr.toFixed(2)}` : ''}`
      : s.complete
        ? 'Innings complete'
        : null);

  const pa = winProbability(s, meta.config.maxOvers, meta.config.maxWickets);
  const other = meta.teams.a.id === team.id ? meta.teams.b : meta.teams.a;
  const NAV: [string, React.ReactNode, () => void][] = [
    ['Graphs', <BarChart3 size={20} />, () => setSub?.('graphs')],
    ['Scorecard', <ListOrdered size={20} />, () => setSub?.('scorecard')],
    ['Table', <Table2 size={20} />, () => setSub?.('points')],
    ['Schedule', <CalendarDays size={20} />, () => push('schedule')],
  ];

  return (
    <div className="px-4 pb-8">
      {recap && Date.now() - recapAt < 5 * 60_000 && <RecapCard recap={recap} onClose={dismissRecap} onView={() => setSub?.('commentary')} />}
      <section className={cn('-mx-4 px-4 pb-4 pt-1', fxKind && `bloom-${fxKind}`)} aria-label="Score">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2"><TeamCrest short={team.short} color={team.color} size={22} /><span className="font-heading text-[15px] font-bold tracking-wide">{team.short}</span><span className="text-[11px] text-muted">{innings === 1 ? '1st inns' : '2nd inns'}</span></div>
            <div className="mt-1 flex items-baseline leading-none">
              <span className="num flex items-baseline text-[56px] font-bold"><RollingNumber value={s.runs} /><span className="mx-0.5 text-muted">/</span><RollingNumber value={s.wkts} /></span>
              <span className="num ml-2 text-[18px] text-muted">({s.overs})</span>
            </div>
          </div>
          <dl className="num shrink-0 space-y-1 pb-1 text-right text-[12px]">
            <div><dt className="inline text-muted">CRR </dt><dd className="inline text-[14px] font-bold">{s.rr.toFixed(2)}</dd></div>
            {chase ? <div><dt className="inline text-muted">RRR </dt><dd className="inline text-[14px] font-bold text-gold">{s.rrr != null ? s.rrr.toFixed(2) : '–'}</dd></div> : <div><dt className="inline text-muted">Balls left </dt><dd className="inline text-[14px] font-bold">{Math.max(0, maxBalls - s.legalBalls)}</dd></div>}
          </dl>
        </div>
        {status && <p className="mt-2 text-[14px] font-semibold text-lime" aria-live="polite">{status}</p>}
        {chase && <p className="mt-0.5 text-[12px] text-muted">Target {s.target} · {other.name} set it</p>}
      </section>

      <LiveTables batters={view.batters} bowler={view.bowler} />

      <SectionHead title="Key stats" />
      <KeyStats card={view.card} groups={groups} />
      <p className="mt-1 text-[11px] text-muted">Toss details are not available for this match.</p>

      <div className="mt-6 border-t border-line pt-4">
        <BallRow balls={view.last6} newestSeq={lastLiveSeq} label="Recent" />
        <div className="mt-4"><WinProbability a={team.short} b={other.short} pa={pa} /></div>
      </div>

      <nav aria-label="Match sections" className="mt-6 grid grid-cols-4 border-y border-line">
        {NAV.map(([label, icon, fn]) => (
          <button key={label} onClick={fn} className="flex h-16 flex-col items-center justify-center gap-1 text-[11.5px] font-semibold text-ink active:bg-white/5 [&>svg]:text-lime">{icon}{label}</button>
        ))}
      </nav>

      <SectionHead title="Commentary" right={<button onClick={() => setSub?.('commentary')} className="text-[12px] font-semibold text-lime">Full commentary</button>} />
      <ul>{recent.map((b) => <CommentaryItem key={b.seq} b={b} text={commentText(b, commentary[b.seq])} fresh={b.seq === lastLiveSeq} />)}</ul>
      {commentary[last.seq]?.source !== 'ai' && <p className="pb-1 text-[11px] text-muted">Showing data-based commentary. AI commentary appears when available.</p>}

      <SectionHead title="Over summary" />
      <OverSummary inn={inn} />

      <SectionHead title="Predict the next over" />
      <PredictionPreview />

      <SectionHead title="More" />
      <ul className="divide-y divide-line/60">
        <li><button onClick={() => goTab('ask')} className="flex min-h-[52px] w-full items-center gap-3 text-left active:opacity-60"><Sparkles size={18} className="text-lime" /><span className="flex-1"><span className="block text-[14px] font-semibold">Ask anything about this match</span><span className="block text-[11.5px] text-muted">Answers use stored ball data only</span></span><ChevronRight size={16} className="text-muted" /></button></li>
        <li><button onClick={() => goTab('fans')} className="flex min-h-[52px] w-full items-center gap-3 text-left active:opacity-60"><MessageCircle size={18} className="text-lime" /><span className="flex-1"><span className="block text-[14px] font-semibold">Fan Zone</span><span className="block text-[11.5px] text-muted">{viewers > 1 ? `${viewers} fans chatting` : 'Join the live chat'}</span></span><ChevronRight size={16} className="text-muted" /></button></li>
      </ul>

      {hl.length > 0 && (
        <>
          <SectionHead title="Match highlights" right={<button onClick={() => setSub?.('highlights')} className="text-[12px] font-semibold text-lime">See all</button>} />
          <ul>{hl.map((b) => <CommentaryItem key={b.seq} b={b} text={commentText(b, commentary[b.seq])} />)}</ul>
        </>
      )}

      <SummaryCard cycle={meta.cycle} />
    </div>
  );
}
