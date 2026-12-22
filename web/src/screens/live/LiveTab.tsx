import { useMemo } from 'react';
import { BallRow, BattersCard, BowlerCard } from '../../components/match/Parts';
import { RollingNumber, TeamCrest } from '../../components/ui/Cricket';
import { EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Card } from '../../components/ui/Surface';
import { battingTeamOf, currentInnings, describeBall, groupOvers, inningsBalls, liveView, resultOf } from '../../lib/derive';
import { useFx } from '../../store/fx';
import { useFxAllowed } from '../../lib/fxScope';
import { useMatch } from '../../store/match';
import { cn } from '../../lib/cn';
import { Clock, MessageCircle, Sparkles } from 'lucide-react';
import { PredictionPreview } from '../home/HomeScreen';
import { isHighlight } from './HighlightsTab';
import { CommentaryItem, KeyStats, OverSummary, SectionHead, commentText } from './LiveSections';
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

export function LiveTab({ setSub }: { setSub?: (s: 'commentary' | 'highlights') => void }) {
  const goTab = useNav((n) => n.go);
  const viewers = useLive((l) => l.viewers);
  const { meta, balls, commentary, lastLiveSeq } = useMatch();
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

  return (
    <div className="space-y-3 px-4 pb-6">
      <Card className={cn('p-4', fxKind && `bloom-${fxKind}`)}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TeamCrest short={team.short} color={team.color} size={40} />
            <div className="min-w-0">
              <div className="truncate font-heading text-[16px] font-semibold leading-tight">{team.name}</div>
              <div className="text-[11px] text-muted">{innings === 1 ? '1st innings' : '2nd innings'}{!s.complete && ' · Practice match'}</div>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="flex items-baseline justify-end text-[52px] font-bold leading-none">
              <RollingNumber value={s.runs} />
              <span className="mx-0.5 text-muted">/</span>
              <RollingNumber value={s.wkts} />
            </div>
            <div className="num mt-1 text-[12px] text-muted">{s.overs} ov</div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-3 text-[12px] text-muted">
          <span>CRR <b className="num text-ink">{s.rr.toFixed(2)}</b></span>
          {chase ? (
            <>
              <span>Target <b className="num text-ink">{s.target}</b></span>
              <span>RRR <b className="num text-ink">{s.rrr != null ? s.rrr.toFixed(2) : '–'}</b></span>
            </>
          ) : (
            <span>Balls left <b className="num text-ink">{Math.max(0, maxBalls - s.legalBalls)}</b></span>
          )}
        </div>
        {status && <p className="mt-2 text-[14px] font-semibold text-brand" aria-live="polite">{status}</p>}
      </Card>

      <BattersCard batters={view.batters} />
      <BowlerCard bowler={view.bowler} />

      <Card className="p-4">
        <BallRow balls={view.last6} newestSeq={lastLiveSeq} label="Last 6 balls" />
      </Card>

      <SectionHead title="Commentary" right={<button onClick={() => setSub?.('commentary')} className="text-[12px] font-semibold text-lime">Full commentary</button>} />
      <Card className="px-4">
        <ul>{recent.map((b) => <CommentaryItem key={b.seq} b={b} text={commentText(b, commentary[b.seq])} fresh={b.seq === lastLiveSeq} />)}</ul>
        {commentary[last.seq]?.source !== 'ai' && <p className="pb-3 text-[11px] text-muted">Showing data-based commentary. AI commentary appears when available.</p>}
      </Card>

      <SectionHead title="Over summary" />
      <OverSummary inn={inn} />

      <SectionHead title="Key stats" />
      <KeyStats card={view.card} groups={groups} />

      <SectionHead title="Predict the next over" />
      <PredictionPreview />

      <div className="grid grid-cols-2 gap-3">
        <button onClick={() => goTab('ask')} className="rounded-2xl border border-lime/20 bg-surface p-3.5 text-left active:scale-[0.98]">
          <Sparkles size={18} className="text-lime" />
          <div className="mt-2 text-[13px] font-semibold">Ask anything about this match</div>
          <div className="mt-0.5 text-[11px] text-muted">Answers use stored ball data only</div>
        </button>
        <button onClick={() => goTab('fans')} className="rounded-2xl border border-line bg-surface p-3.5 text-left active:scale-[0.98]">
          <MessageCircle size={18} className="text-lime" />
          <div className="mt-2 text-[13px] font-semibold">Fan Zone</div>
          <div className="mt-0.5 text-[11px] text-muted">{viewers > 1 ? `${viewers} fans chatting` : 'Join the live chat'}</div>
        </button>
      </div>

      {hl.length > 0 && (
        <>
          <SectionHead title="Match highlights" right={<button onClick={() => setSub?.('highlights')} className="text-[12px] font-semibold text-lime">See all</button>} />
          <Card className="px-4"><ul>{hl.map((b) => <CommentaryItem key={b.seq} b={b} text={commentText(b, commentary[b.seq])} />)}</ul></Card>
        </>
      )}

      <SummaryCard cycle={meta.cycle} />

    </div>
  );
}
